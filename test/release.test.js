import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import nodemailer from 'nodemailer';
import { createCollaboration } from '../collaboration.mjs';
import { readDeployment } from '../deployment.mjs';
import { makeInvitationSender } from '../invitations.mjs';
import { acceptanceReport, validatePilotReview } from '../public/pilot-review.js';
import { createProject } from '../public/model.js';
import { createRecoveryBundle, restoreRecoveryBundle, verifyRecoveryBundle } from '../recovery.mjs';

test('hosted registration needs a matching invitation, email delivery is explicit, and cookies require TLS', async t => {
  const hosted = 'https://planner.example.test';
  const bootstrap = 'verification-only-test-bootstrap-token-32';
  const delivered = [];
  const store = createCollaboration(':memory:', {
    hosted: true, bootstrapEmail: 'owner@example.test', bootstrapToken: bootstrap,
    sendInvitation: async message => { delivered.push(message); }
  });
  const server = createServer((request, response) => store.api(request, response, new URL(request.url, hosted)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); store.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  async function post(path, payload, { status = 200, origin = hosted, account = '' } = {}) {
    const response = await fetch(base + '/api/' + path, {
      method: 'POST', headers: { origin, 'content-type': 'application/json', cookie: account },
      body: JSON.stringify(payload)
    });
    assert.equal(response.status, status, path);
    return { result: await response.json(), setCookie: response.headers.get('set-cookie') };
  }
  const owner = { mode: 'register', email: 'owner@example.test', name: 'Release Owner', password: 'A verification password' };
  await post('session', owner, { status: 403 });
  const registration = await post('session', { ...owner, token: bootstrap });
  assert.match(registration.setCookie, /^__Host-avit_session=.*HttpOnly.*SameSite=Strict.*Secure/);
  cookie = registration.setCookie.split(';')[0];
  const project = createProject('Release QA');
  const { result: shared } = await post('projects', project, { account: cookie });
  const path = 'projects/' + shared.id + '/members';
  const manual = await post(path, { identifier: 'manual@example.test', role: 'reviewer', discipline: 'AV' }, { account: cookie });
  assert.ok(manual.result.token);
  assert.equal(delivered.length, 0);
  await post(path, { identifier: 'demo@example.test', role: 'editor', discipline: 'AV', delivery: 'email' }, { account: cookie, origin: 'https://other.example.test', status: 403 });
  const sent = await post(path, { identifier: 'demo@example.test', role: 'editor', discipline: 'AV', delivery: 'email' }, { account: cookie });
  assert.equal(sent.result.delivered, true);
  assert.equal(sent.result.token, undefined);
  assert.equal(delivered[0].email, 'demo@example.test');
  const invite = { ...owner, name: 'Invited editor', token: delivered[0].token };
  await post('session', { ...invite, email: 'wrong@example.test' }, { status: 403 });
  const accepted = await post('session', { ...invite, email: 'demo@example.test' });
  assert.equal(accepted.result.projectId, shared.id);
});

test('the invitation message carries the code in the link fragment', async () => {
  const transport = nodemailer.createTransport({ jsonTransport: true });
  let payload;
  const sender = makeInvitationSender({
    async sendMail(mail) {
      payload = JSON.parse((await transport.sendMail(mail)).message);
    }
  }, 'https://planner.example.test', 'no-reply@example.test');
  await sender({ email: 'recipient@example.test', token: 'one-time-sample', project: 'Museum', inviter: 'Manager' });
  assert.equal(payload.to[0].address, 'recipient@example.test');
  assert.match(payload.text, /https:\/\/planner\.example\.test\/#invite=one-time-sample/);
});

test('backup captures SQLite WAL changes and recovery preserves data while invalidating sign-ins and invites', async () => {
  const root = await mkdtemp(join(tmpdir(), 'avitplanner-recovery-test-'));
  const source = join(root, 'live.sqlite');
  const service = createCollaboration(source);
  const db = new DatabaseSync(source);
  try {
    db.exec("INSERT INTO users VALUES('user','test@example.test','Tester','salt','hash'); INSERT INTO sessions VALUES('session','user',9876543210000);");
    db.exec("INSERT INTO projects(id,name,building,floor,directory) VALUES('project','Release QA','Building','Floor','{}'); INSERT INTO members VALUES('project','user','owner','AV');");
    db.exec("INSERT INTO invites(token,project_id,email,role,discipline,expiry) VALUES('token','project','editor@example.test','editor','AV',9876543210000);");
    const content = JSON.stringify(createProject('Backup fixture').drawing);
    const digest = createHash('sha256').update(content).digest('hex');
    db.prepare('INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('revision', 'project', 'user', null, 1, 'issued', 'Issued', '2026-12-05T00:00:00Z', content, digest, null);
    const folder = join(root, 'backup');
    const restored = join(root, 'restored');
    const manifest = await createRecoveryBundle(source, folder, '0.4.0');
    assert.equal(manifest.projects, 1);
    assert.equal(manifest.revisions, 1);
    assert.deepEqual(await verifyRecoveryBundle(folder), manifest);
    await assert.rejects(restoreRecoveryBundle(folder, root), /EEXIST/);
    assert.equal((await restoreRecoveryBundle(folder, restored)).sessionsReset, true);
    const result = new DatabaseSync(join(restored, 'team.sqlite'), { readOnly: true });
    try {
      assert.equal(result.prepare('SELECT digest FROM revisions').get().digest, digest);
      assert.equal(result.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 0);
      assert.equal(result.prepare('SELECT redeemed FROM invites').get().redeemed, 1);
      assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 1);
    } finally { result.close(); }
    const audit = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
    audit.sha256 = 'a'.repeat(64);
    await writeFile(join(folder, 'manifest.json'), JSON.stringify(audit));
    await assert.rejects(verifyRecoveryBundle(folder), /checksum/);
  } finally {
    db.close();
    service.close();
  }
});

test('pilot reports retain provisional state and require evidence for reviewed items', () => {
  const project = createProject('INA Museum');
  assert.throws(() => validatePilotReview({ scale: { status: 'verified', evidence: '  ' } }), /evidence reference/);
  assert.match(acceptanceReport(project, 'v1'), /Provisional \/ not to scale/);
  project.directory = { pilotReview: validatePilotReview({ source: { status: 'verified', evidence: 'Owner reference stamped R2' } }) };
  assert.match(acceptanceReport(project, 'v1'), /1 of 5 checks/);
});

test('deployment configuration retains loopback defaults and validates secure public origins', () => {
  assert.deepEqual(readDeployment({}).allowedHosts, ['127.0.0.1:4173', 'localhost:4173']);
  assert.throws(() => readDeployment({ AVITPLANNER_PUBLIC_ORIGIN: 'http://unstable.example.test' }), /HTTPS/);
  assert.throws(() => readDeployment({ AVITPLANNER_SMTP_HOST: 'relay.example.test' }), /Email delivery/);
  assert.deepEqual(readDeployment({ AVITPLANNER_PUBLIC_ORIGIN: 'https://planner.example.test' }).allowedHosts, ['planner.example.test']);
});

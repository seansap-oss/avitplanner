import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { createCollaboration } from '../collaboration.mjs';
import { createProject } from '../public/model.js';

test('team project isolation, invitation scope, append-only branches, note replies, and directory changes', async t => {
  const collaboration = createCollaboration(':memory:');
  const server = createServer((req, res) => collaboration.api(req, res, new URL(req.url, 'http://' + req.headers.host)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    collaboration.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  function client() {
    let cookie = '';
    return async (path, { method = 'GET', body, expected = 200 } = {}) => {
      const headers = { origin, cookie };
      if (body) headers['content-type'] = 'application/json';
      const response = await fetch(origin + '/api/' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const data = await response.json();
      assert.equal(response.status, expected, method + ' ' + path + ': ' + JSON.stringify(data));
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return data;
    };
  }
  const owner = client(), editor = client(), reviewer = client(), outsider = client();
  for (const [account, name] of [[owner, 'Owner'], [editor, 'Editor'], [reviewer, 'Reviewer'], [outsider, 'Outsider']]) {
    const { user } = await account('session', { method: 'POST', body: { mode: 'register', email: name + '@example.test', name, password: 'Test password 123' } });
    account.user = user;
  }
  const drawing = createProject('Museum drawing').drawing;
  const project = await owner('projects', { method: 'POST', body: { drawing, name: 'Museum', building: 'Museum building', floor: 'Ground floor' } });
  const path = 'projects/' + project.id;
  const issued = project.revisions[0];
  assert.equal(issued.visibility, 'issued');
  await outsider(path, { expected: 404 });
  const { token } = await owner(path + '/members', { method: 'POST', body: { identifier: 'Editor@example.test', role: 'editor', discipline: 'AV' } });
  await outsider('redeem', { method: 'POST', body: { token }, expected: 403 });
  await editor('redeem', { method: 'POST', body: { token } });
  await editor('redeem', { method: 'POST', body: { token }, expected: 403 });
  await owner(path + '/members', { method: 'POST', body: { identifier: reviewer.user.id, role: 'reviewer', discipline: 'Review' } });
  const save = { parentId: issued.id, saveId: randomUUID(), drawing, label: 'AV working' };
  await reviewer(path + '/revisions', { method: 'POST', body: save, expected: 403 });
  const [draft, other] = await Promise.all([
    editor(path + '/revisions', { method: 'POST', body: save }),
    owner(path + '/revisions', { method: 'POST', body: { ...save, saveId: randomUUID(), label: 'Independent revision' } })
  ]);
  assert.notEqual(draft.revision.id, other.revision.id);
  assert.equal(draft.revision.parentId, other.revision.parentId);
  assert.equal((await editor(path + '/revisions', { method: 'POST', body: save })).revision.id, draft.revision.id);
  await owner(path + '/revisions/' + draft.revision.id, { expected: 404 });
  await outsider(path + '/revisions/' + issued.id, { expected: 404 });
  await owner(path + '/revisions/' + issued.id, { method: 'DELETE', expected: 404 });
  const shared = await editor(path + '/revisions/' + draft.revision.id + '/review', { method: 'POST', body: { label: 'Please review AV' } });
  const published = await owner(path + '/revisions/' + shared.revision.id + '/issue', { method: 'POST', body: { label: 'Issued for coordination' } });
  assert.equal(published.revision.visibility, 'issued');
  assert.equal((await owner(path + '/revisions/' + issued.id)).revision.digest, issued.digest);
  const directory = { number: 'INA-101', contacts: [{ name: 'AV contact', discipline: 'AV', phone: '+00 555 0100' }], sites: [{ x: 0.2, y: 0.4, name: 'Meeting point' }] };
  await editor(path + '/directory', { method: 'PUT', body: { directory, version: 0 }, expected: 403 });
  await owner(path + '/directory', { method: 'PUT', body: { directory, version: 0 } });
  await owner(path + '/directory', { method: 'PUT', body: { directory, version: 0 }, expected: 409 });
  assert.equal((await reviewer(path)).directory.number, 'INA-101');
  const update = { discipline: 'AV', status: 'In progress', percent: 45, due: '2026-12-15', note: 'Speaker positions surveyed', visibility: 'team' };
  await editor(path + '/progress', { method: 'POST', body: { ...update, discipline: 'IT' }, expected: 403 });
  await reviewer(path + '/progress', { method: 'POST', body: update, expected: 403 });
  await outsider(path + '/progress', { expected: 404 });
  await editor(path + '/progress', { method: 'POST', body: update });
  assert.equal((await owner(path + '/progress')).latest[0].percent, 45);
  assert.equal((await reviewer(path + '/progress')).recent.length, 0);
  await owner(path + '/progress', { method: 'POST', body: { ...update, percent: 60, visibility: 'reviewers' } });
  assert.deepEqual((await reviewer(path + '/progress')).recent.map(entry => entry.percent), [60]);
  await owner(path + '/progress', { method: 'POST', body: { ...update, percent: 65 } });
  assert.equal((await reviewer(path + '/progress')).recent.length, 0);
  assert.equal((await owner(path + '/progress')).recent.length, 3);
  const { id: note } = await reviewer(path + '/notes', { method: 'POST', body: { color: 'blue', type: 'pin', category: 'AV', body: 'Review location', anchor: { x: 120, y: 300 } } });
  const { id: message } = await editor(path + '/messages', { method: 'POST', body: { channel: 'AV', body: 'Please check 👍', note } });
  await reviewer(path + '/messages', { method: 'POST', body: { channel: 'AV', body: 'Will do', note, parent: message } });
  await owner(path + '/messages/' + message + '/reaction', { method: 'PUT', body: { emoji: '✅', active: true } });
  const { messages } = await editor(path + '/messages?channel=AV&note=' + note);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].reactions[0].count, 1);
  assert.equal(messages[1].parent_id, message);
  await owner(path + '/notes/' + note, { method: 'PATCH', body: { resolved: true } });
  assert.ok((await reviewer(path + '/notes')).notes[0].resolved_at);
  await owner(path + '/members/' + reviewer.user.id, { method: 'PATCH', body: { revoke: true } });
  await reviewer(path + '/notes', { expected: 404 });
});

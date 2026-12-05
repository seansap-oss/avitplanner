import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

const checksum = value => createHash('sha256').update(value).digest('hex');
const format = 'avitplanner-sqlite-backup-v1';

async function fileHash(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function inspect(database, checkRevisions = true) {
  const integrity = database.prepare('PRAGMA integrity_check').all();
  if (integrity.length !== 1 || Object.values(integrity[0])[0] !== 'ok') throw new Error('SQLite integrity check failed.');
  if (database.prepare('PRAGMA foreign_key_check').get()) throw new Error('A database relationship is inconsistent.');
  const summary = database.prepare(`
    SELECT (SELECT COUNT(*) FROM projects) AS projects,
           (SELECT COUNT(*) FROM revisions) AS revisions,
           (SELECT COUNT(*) FROM notes) AS notes,
           (SELECT COUNT(*) FROM messages) AS messages
  `).get();
  if (checkRevisions) {
    for (const item of database.prepare('SELECT content,digest FROM revisions').iterate()) {
      if (checksum(item.content) !== item.digest) throw new Error('A drawing revision failed its content hash check.');
    }
  }
  return { ...summary };
}

export async function createRecoveryBundle(source, destination, appVersion) {
  const database = new DatabaseSync(resolve(source), { readOnly: true });
  const target = resolve(destination);
  try {
    await mkdir(target, { mode: 0o700 });
    const temp = join(target, 'team.partial.sqlite');
    const file = join(target, 'team.sqlite');
    await backup(database, temp);
    await chmod(temp, 0o600);
    const snapshot = new DatabaseSync(temp);
    let summary;
    try {
      snapshot.exec('PRAGMA journal_mode = DELETE;');
      summary = inspect(snapshot);
    } finally { snapshot.close(); }
    await rename(temp, file);
    const manifest = { format, appVersion, createdAt: new Date().toISOString(), sha256: await fileHash(file), ...summary };
    await writeFile(join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    return manifest;
  } finally {
    database.close();
  }
}

export async function verifyRecoveryBundle(bundle) {
  const folder = resolve(bundle);
  const data = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'));
  if (data.format !== format || !/^[a-f0-9]{64}$/.test(data.sha256)) throw new Error('This folder has no supported AVITPlanner recovery manifest.');
  const path = join(folder, 'team.sqlite');
  if (await fileHash(path) !== data.sha256) throw new Error('The backup file checksum does not match.');
  const snapshot = new DatabaseSync(path, { readOnly: true });
  try {
    const summary = inspect(snapshot);
    if (Object.entries(summary).some(([key, value]) => data[key] !== value)) throw new Error('The backup record counts do not match the manifest.');
  } finally { snapshot.close(); }
  return data;
}

export async function restoreRecoveryBundle(bundle, destination) {
  const data = await verifyRecoveryBundle(bundle);
  const source = new DatabaseSync(join(resolve(bundle), 'team.sqlite'), { readOnly: true });
  const target = resolve(destination);
  try {
    await mkdir(target, { mode: 0o700 });
    const temp = join(target, 'team.partial.sqlite');
    await backup(source, temp);
    await chmod(temp, 0o600);
    const restored = new DatabaseSync(temp);
    try {
      restored.exec('PRAGMA journal_mode = DELETE; BEGIN IMMEDIATE; DELETE FROM sessions; UPDATE invites SET redeemed=1; COMMIT;');
      inspect(restored);
    } finally { restored.close(); }
    await rename(temp, join(target, 'team.sqlite'));
    return { ...data, sessionsReset: true };
  } finally { source.close(); }
}

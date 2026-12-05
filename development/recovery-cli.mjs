import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRecoveryBundle, restoreRecoveryBundle, verifyRecoveryBundle } from '../recovery.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = resolve(root, process.env.AVITPLANNER_DATA_DIR || '.avitplanner-data');
const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const [command, input, output, ...extra] = process.argv.slice(2);

try {
  if (extra.length) throw new Error('Too many arguments.');
  let result;
  if (command === 'backup' && !output) {
    const stock = resolve(root, '.avitplanner-data', 'backups');
    if (!input) await mkdir(stock, { recursive: true });
    const destination = input ? resolve(input) : resolve(stock, new Date().toISOString().replace(/[:.]/g, '-'));
    result = await createRecoveryBundle(resolve(data, 'team.sqlite'), destination, version);
    console.log('Backup created at ' + destination);
  } else if (command === 'verify' && input && !output) {
    result = await verifyRecoveryBundle(resolve(input));
    console.log('Backup verified.');
  } else if (command === 'restore' && input && output) {
    result = await restoreRecoveryBundle(resolve(input), resolve(output));
    console.log('Recovery copy created at ' + resolve(output) + '. Existing data was preserved.');
  } else {
    throw new Error('Use backup [new-directory], verify <backup-directory>, or restore <backup-directory> <new-directory>.');
  }
  console.log(JSON.stringify({ appVersion: result.appVersion, projects: result.projects, revisions: result.revisions, notes: result.notes,
    messages: result.messages, ...(result.sessionsReset ? { sessionsReset: true } : {}) }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

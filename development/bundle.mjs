import { spawnSync } from 'node:child_process';
import { access, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const output = resolve(root, '.avitplanner-data', 'releases');
const final = resolve(output, 'avitplanner-v' + version + '.tar.gz');
const temporary = resolve(output, randomUUID() + '.partial');
const releaseFiles = [
  'package.json', 'package-lock.json', 'server.mjs', 'collaboration.mjs', 'deployment.mjs', 'invitations.mjs', 'recovery.mjs',
  'public', 'test', 'development/RELEASE_TIME.txt', 'development/recovery-cli.mjs', 'development/bundle.mjs', 'development/build-web.mjs', 'release',
  'README.md', 'PROJECT_STATUS.md', 'docs/RELEASE.md', 'docs/ROADMAP.md', '.env.example', 'Open AVITPlanner.cmd'
];
let staged = false;
try {
  await mkdir(output, { recursive: true, mode: 0o700 });
  if (await access(final).then(() => true, () => false)) throw new Error('A bundle for this version already exists.');
  const reservation = await open(temporary, 'wx', 0o600);
  staged = true;
  await reservation.close();
  const tar = spawnSync('tar', ['-czf', temporary, '--', ...releaseFiles], { cwd: root, stdio: 'inherit' });
  if (tar.status !== 0) throw tar.error ?? new Error('Could not create a release archive.');
  await rename(temporary, final);
  staged = false;
  console.log('Release bundle created at ' + final);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (staged) await unlink(temporary);
}

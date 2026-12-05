import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const vendor = new URL('vendor/', output);
const files = {
  'three.module.js': 'build/three.module.js',
  'three.core.js': 'build/three.core.js',
  'OrbitControls.js': 'examples/jsm/controls/OrbitControls.js'
};
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const builtAt = (await readFile(new URL('development/RELEASE_TIME.txt', root), 'utf8')).trim();

await cp(new URL('public/', root), output, { recursive: true });
await mkdir(vendor, { recursive: true });
await Promise.all(Object.entries(files).map(([name, path]) =>
  copyFile(new URL('node_modules/three/' + path, root), new URL(name, vendor))));
await copyFile(new URL('node_modules/three/LICENSE', root), new URL('three-LICENSE.txt', vendor));
await writeFile(new URL('release.json', output), JSON.stringify({ version, builtAt, browserOnly: true }) + '\n');

import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCollaboration } from './collaboration.mjs';
import { readDeployment } from './deployment.mjs';
import { configureInvitations } from './invitations.mjs';

const directory = dirname(fileURLToPath(import.meta.url));
const root = resolve(directory, 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };
const three = resolve(directory, 'node_modules', 'three');
const vendor = new Map([
  ['/vendor/three.module.js', resolve(three, 'build', 'three.module.js')],
  ['/vendor/three.core.js', resolve(three, 'build', 'three.core.js')],
  ['/vendor/OrbitControls.js', resolve(three, 'examples', 'jsm', 'controls', 'OrbitControls.js')]
]);
const { version } = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8'));
const builtAt = (await readFile(resolve(directory, 'development', 'RELEASE_TIME.txt'), 'utf8')).trim();
const settings = readDeployment(process.env);
const { port } = settings;
const data = resolve(directory, process.env.AVITPLANNER_DATA_DIR || '.avitplanner-data');
await mkdir(data, { recursive: true, mode: 0o700 });
const team = createCollaboration(resolve(data, 'team.sqlite'), {
  hosted: Boolean(settings.origin), sendInvitation: configureInvitations(settings),
  bootstrapEmail: settings.bootstrapEmail, bootstrapToken: settings.bootstrapToken
});
const html = await readFile(resolve(root, 'index.html'), 'utf8');
const importMap = html.match(/<script type="importmap">([^<]+)<\/script>/)?.[1] ?? '';
const importHash = createHash('sha256').update(importMap).digest('base64');
const pagePolicy = [
  "default-src 'self'",
  "script-src 'self' 'sha256-" + importHash + "'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'"
].join('; ');

const server = createServer({ headersTimeout: 12000, requestTimeout: 45000 }, async (request, response) => {
  try {
    const host = request.headers.host;
    if (!settings.allowedHosts.includes(host) || !request.url.startsWith('/') || request.url.startsWith('//')) {
      response.writeHead(403).end();
      return;
    }
    const origin = settings.origin ?? 'http://' + host;
    const address = new URL(request.url, origin);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    response.setHeader('Content-Security-Policy', pagePolicy);
    if (settings.origin) response.setHeader('Strict-Transport-Security', 'max-age=31536000');
    if (address.pathname.startsWith('/api/')) {
      await team.api(request, response, address);
      return;
    }
    if (!['HEAD', 'GET'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const pathname = decodeURIComponent(address.pathname);
    const requestedFile = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!requestedFile.startsWith(root + sep) || /[\\:]/.test(pathname)) {
      response.writeHead(404).end();
      return;
    }
    const type = types[extname(requestedFile)];
    if (!type) {
      response.writeHead(404).end();
      return;
    }
    const ready = pathname !== '/healthz.json' || team.ready();
    const content = pathname === '/release.json' ? JSON.stringify({ version, builtAt })
      : pathname === '/healthz.json' ? JSON.stringify({ status: ready ? 'ready' : 'unavailable', version })
        : await readFile(vendor.get(pathname) ?? requestedFile);
    response.writeHead(ready ? 200 : 503, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch {
    response.writeHead(404).end();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log('AVITPlanner http://127.0.0.1:' + port);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => team.close()));
}

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const fromRoot = path => new URL(path, root);
const secure = process.argv.includes('--secure');
const stagingRef = process.env.SIRAX_ADMIN_STAGING_REF ?? '';
const publishableKey = process.env.SIRAX_ADMIN_PUBLISHABLE_KEY ?? '';
if (secure && (!/^[a-z]{20}$/.test(stagingRef) || stagingRef === 'ntonjvdvgrmqbzlcrlqy'
  || !/^sb_publishable_[\w-]+$/.test(publishableKey))) {
  throw new Error('A dedicated staging reference and a Supabase publishable key are required');
}
const project = secure ? `https://${stagingRef}.supabase.co` : '';
const port = Number(process.argv.slice(2).find(arg => arg !== '--secure') ?? (secure ? 4181 : 4180));
const [script, css, logo] = await Promise.all([
  build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: [secure ? 'src/admin/BrvmSecureAdmin.tsx' : 'src/design/BrvmAdmin.tsx'],
    bundle: true,
    minify: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', __BRVM_RECIPE__: JSON.stringify({ project, publishableKey }) },
    write: false
  }),
  Promise.all(['src/styles.css', 'src/design/brvm-admin.css'].map(path => readFile(fromRoot(path), 'utf8')))
    .then(files => files.join('\n')),
  readFile(fromRoot('src/assets/logo-compact.png'))
]);

const assets = new Map([
  ['/preview.js', ['text/javascript; charset=utf-8', script.outputFiles[0].contents]],
  ['/preview.css', ['text/css; charset=utf-8', css]],
  ['/logo.png', ['image/png', logo]]
]);

createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const language = pathname === '/en/' ? 'en' : 'fr';
  const entry = ['/', '/fr/', '/en/'].includes(pathname);
  const asset = assets.get(pathname);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'${secure ? `; connect-src ${project}` : ''}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
  } else if (entry) {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>SIRAX · Administration BRVM</title>
<link rel="stylesheet" href="/preview.css"><script src="/preview.js" defer></script></head><body><div id="root"></div></body></html>`);
  } else if (asset) {
    response.writeHead(200, { 'Content-Type': asset[0] }).end(asset[1]);
  } else {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', function () {
  console.log(`SIRAX administration · http://127.0.0.1:${this.address().port}/fr/`);
});

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8'
};
const host = '127.0.0.1';
const requestedPort = process.env.PORT;
const port = Number(requestedPort ?? 4173);

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const { pathname, search } = new URL(request.url, 'http://localhost');
    const destination = resolve(root, '.' + decodeURIComponent(pathname));
    if (destination !== root && !destination.startsWith(root + sep)) {
      response.writeHead(404).end();
      return;
    }
    const metadata = await stat(destination);
    const directory = metadata.isDirectory();
    if (directory && !pathname.endsWith('/')) {
      response.writeHead(308, { Location: pathname + '/' + search }).end();
      return;
    }
    const file = directory ? resolve(destination, 'index.html') : destination;
    const details = directory ? await stat(file) : metadata;
    if (!details.isFile()) { response.writeHead(404).end(); return; }
    const etag = `W/"${details.size}-${details.mtimeMs}"`;
    const immutable = /^\/assets\/chunks\/[^/]+-[A-Z0-9]{8}\.js$/.test(pathname);
    const cacheHeaders = { ETag: etag, 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' };
    const matches = request.headers['if-none-match']?.split(',').some(tag => tag.trim() === etag || tag.trim() === '*');
    if (matches) { response.writeHead(304, cacheHeaders).end(); return; }
    const data = request.method === 'HEAD' ? undefined : await readFile(file);
    response.writeHead(200, { ...cacheHeaders, 'Content-Length': details.size,
      'Content-Type': types[extname(file).toLowerCase()] ?? 'application/octet-stream' });
    response.end(data);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404');
  }
});

server.on('listening', () => {
  console.log(`SIRAX · http://${host}:${server.address().port}`);
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE' && requestedPort === undefined && error.port === port) {
    console.log(`Le port ${port} est occupé. SIRAX cherche un port libre.`);
    server.listen(0, host);
    return;
  }
  console.error(error.code === 'EADDRINUSE'
    ? `Le port ${port} est occupé. Indiquez un autre port avec PORT.`
    : `Impossible de démarrer SIRAX. ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, host);

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 4321;
const BASE_PATH = '/chess-vibes/';
const ROOT = resolve(fileURLToPath(new URL('../dist/chess-vibes/browser', import.meta.url)));

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveFile(urlPath) {
  if (!urlPath.startsWith(BASE_PATH)) {
    return null;
  }
  const relative = urlPath.slice(BASE_PATH.length) || 'index.html';
  const file = normalize(join(ROOT, decodeURIComponent(relative)));
  return file.startsWith(ROOT + sep) ? file : null;
}

function notFound(response) {
  response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end('Not found');
}

const server = createServer(async (request, response) => {
  const file = resolveFile(new URL(request.url ?? '/', 'http://localhost').pathname);
  if (file === null) {
    notFound(response);
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) {
      notFound(response);
      return;
    }
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
    });
    createReadStream(file).pipe(response);
  } catch {
    notFound(response);
  }
});

server.listen(PORT, () => {
  process.stdout.write(`serving ${ROOT} at http://localhost:${PORT}${BASE_PATH}\n`);
});

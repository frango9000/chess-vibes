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
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveFile(rawUrl) {
  let relative;
  try {
    const urlPath = new URL(rawUrl, 'http://localhost').pathname;
    if (!urlPath.startsWith(BASE_PATH)) {
      return { status: 404 };
    }
    relative = decodeURIComponent(urlPath.slice(BASE_PATH.length) || 'index.html');
  } catch {
    return { status: 400 };
  }
  const file = normalize(join(ROOT, relative));
  return file.startsWith(ROOT + sep) ? { file } : { status: 404 };
}

function fail(response, status) {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(status === 400 ? 'Bad request' : 'Not found');
}

const server = createServer(async (request, response) => {
  const resolved = resolveFile(request.url ?? '/');
  if (resolved.file === undefined) {
    fail(response, resolved.status);
    return;
  }
  try {
    const info = await stat(resolved.file);
    if (!info.isFile()) {
      fail(response, 404);
      return;
    }
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[extname(resolved.file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
    });
    const stream = createReadStream(resolved.file);
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  } catch {
    fail(response, 404);
  }
});

server.listen(PORT, () => {
  process.stdout.write(`serving ${ROOT} at http://localhost:${PORT}${BASE_PATH}\n`);
});

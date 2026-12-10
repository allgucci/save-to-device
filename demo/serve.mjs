// Serves the assembled demo site (`npm run site` builds it into site/), exactly as GitHub Pages does, plus two
// test-only options used by the simulated browser tests: ?slow=1 streams at ~1.6 MB/s, ?wait delays the reply by 6 s.
//
//   npm run demo                                http://localhost:5178 (secure context on this computer only)
//   HOST=0.0.0.0 TLS_CERT=c.pem TLS_KEY=k.pem npm run demo
//                                               HTTPS on your network, for testing on real phones
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

function resolveFile(pathname) {
  const rel = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
  const file = path.resolve(siteRoot, '.' + decodeURIComponent(rel));
  return file.startsWith(siteRoot + path.sep) ? file : null; // no traversal
}

export function startDemoServer({ port = 0, host = '127.0.0.1', cert, key } = {}) {
  if (!fs.existsSync(path.join(siteRoot, 'index.html'))) throw new Error('site/ is missing: run `npm run site` first');
  const requests = new Map();
  const handler = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    requests.set(url.pathname, (requests.get(url.pathname) ?? 0) + 1);
    const file = resolveFile(url.pathname);
    let stat;
    try {
      stat = file ? fs.statSync(file) : undefined;
    } catch {
      stat = undefined;
    }
    if (!file || !stat?.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    // Test-only: ?wait holds the reply for a fixed 6 s (longer than browsers keep a tap active).
    const wait = url.searchParams.has('wait') ? 6000 : 0;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'content-length': stat.size,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    const slow = url.searchParams.has('slow');
    const stream = fs.createReadStream(file, slow ? { highWaterMark: 16 * 1024 } : undefined);
    if (!slow) {
      stream.pipe(res);
      return;
    }
    stream.on('data', (chunk) => {
      stream.pause();
      res.write(chunk);
      setTimeout(() => stream.resume(), 10);
    });
    stream.on('end', () => res.end());
  };
  const server = cert && key ? https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key) }, handler) : http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const { port: actual } = server.address();
      const shownHost = host === '0.0.0.0' || host === '127.0.0.1' ? 'localhost' : host;
      resolve({ url: `${cert ? 'https' : 'http'}://${shownHost}:${actual}`, requests, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await startDemoServer({ port: Number(process.env.PORT) || 5178, host: process.env.HOST || '127.0.0.1', cert: process.env.TLS_CERT, key: process.env.TLS_KEY });
  console.log(`save-to-device demo: ${s.url}/`);
}

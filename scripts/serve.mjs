import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const routes = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/snapshot.json', ['snapshot.json', 'application/json']]
]);
const port = 4173;
createServer(async (req, res) => {
  const route = routes.get(req.url);
  if (!route || req.method !== 'GET') return res.writeHead(404).end();
  try {
    const body = await readFile(new URL('../dist/' + route[0], import.meta.url));
    res.writeHead(200, {
      'Content-Type': route[1] + '; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'Cache-Control': 'no-store'
    }).end(body);
  } catch {
    res.writeHead(503).end('Run npm run build before starting the dashboard.');
  }
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));

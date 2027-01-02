// Static files with the strictest content security policy the library supports.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDoc } from '../bench/docs.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.csv': 'text/csv', '.txt': 'text/plain; charset=utf-8' };
export const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self'; style-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'; base-uri 'none'; form-action 'none'";

/** Streams a reply in chunks, like a model would. `cut` drops the connection after that many chunks. */
async function reply(url, res) {
  const get = (name, or) => Number(url.searchParams.get(name) ?? or);
  const doc = makeDoc(get('bytes', 6000)), size = get('chunk', 200), cut = get('cut', Infinity);
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  for (let i = 0; i * size < doc.length; i++) {
    if (i === cut) return res.destroy();
    res.write(doc.slice(i * size, (i + 1) * size));
    await new Promise((r) => setTimeout(r, get('gap', 20)));
  }
  res.end();
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/reply') return void reply(url, res);
  const path = normalize(decodeURIComponent(url.pathname));
  const file = join(root, path);
  if (!/^\/(test|dist|bench|storybook-static|site-dist)\//.test(path) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', // The site carries its own policy, and its sandboxed frames count as another origin, as on GitHub Pages.
    ...(path.startsWith('/site-dist/') ? { 'access-control-allow-origin': '*' } : path.startsWith('/storybook-static/') ? {} : { 'content-security-policy': CSP }) });
  createReadStream(file).pipe(res);
}).listen(process.env.PORT ?? 4173);

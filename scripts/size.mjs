// Prints download sizes (brotli) and fails when a budget is exceeded.
import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { root } from './blood.mjs';

const KB = 1024;
const size = (file) => brotliCompressSync(readFileSync(file)).length;
/** A file and everything it imports. */
export function files(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const [, path] of readFileSync(entry, 'utf8').matchAll(/(?:from|import)\s*"(\.[^"]+\.js)"/g)) files(resolve(dirname(entry), path), seen);
  return seen;
}
const total = (entry, wasm) => [...files(join(root, 'dist', `${entry}.js`))].reduce((n, f) => n + size(f), 0) + (wasm ? size(join(root, 'dist', `${wasm}.wasm`)) : 0);

// What: [entry, module, limit in KB]
const BUDGETS = JSON.parse(readFileSync(join(root, 'scripts/budgets.json'), 'utf8'));
export const sizes = () => BUDGETS.map(([entry, wasm, limit]) => ({ entry, bytes: total(entry, wasm), limit: limit * KB }));

if (process.argv[1]?.endsWith('size.mjs')) {
  let over = false;
  for (const { entry, bytes, limit } of sizes()) {
    if (bytes > limit) over = true;
    console.log(`${bytes > limit ? 'OVER' : 'ok  '} ${entry.padEnd(12)} ${(bytes / KB).toFixed(1).padStart(6)} KB of ${limit / KB}`);
  }
  if (over) process.exit(1);
}

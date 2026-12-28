// Table gate: load, filter and sort 100,000 rows, Blood against JavaScript, in a real browser.
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { fork } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
mkdirSync(`${root}bench/.out`, { recursive: true });
await build({ absWorkingDir: root, stdin: { contents: "export * from './src/table-engine.ts'; export * from './bench/table-js.js'; export { loadModule } from './src/shell/loader.ts';", resolveDir: root }, bundle: true, format: 'esm', minify: true, outfile: 'bench/.out/table.js', define: { HASHES: '{}' } });
copyFileSync(`${root}dist/table.wasm`, `${root}bench/.out/table.wasm`);
const server = fork(`${root}test/server.mjs`, { env: { ...process.env, PORT: '4181' } });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4181/bench/blank.html');
  const result = await page.evaluate(async () => {
    const { BloodEngine, JsEngine, loadModule } = await import('/bench/.out/table.js');
    await loadModule('table');
    let seed = 5;
    const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const first = 'Ana Bob Chloé Dev Eve Finn Zoë Hana Ivan José'.split(' '), city = ['Berlin', 'São Paulo', '"New York, NY"', 'Oslo', '"The ""Hub"""'];
    const csv = 'id,name,city,amount,date,note\n' + Array.from({ length: 100000 }, (_, i) => `${i},${first[random(10)]} ${random(5000)},${city[random(5)]},${(random(1e6) / 100).toFixed(2)},2026-0${1 + random(9)}-1${random(10)},note ${random(1e6)} text`).join('\n') + '\n';
    const bytes = new TextEncoder().encode(csv);
    const steps = [['sort number', '', { column: 3, numeric: true, descending: true }], ['filter 1', 'zoë', { column: 3, numeric: true, descending: true }], ['filter 2', 'new york', { column: 3, numeric: true, descending: true }], ['filter 3', '99', { column: 3, numeric: true, descending: true }], ['sort text', '99', { column: 1, numeric: false, descending: false }], ['no filter', '', { column: 1, numeric: false, descending: false }]];
    const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
    const times = { blood: {}, js: {} };
    let same = true;
    for (let round = 0; round < 7; round++) {
      const pages = {};
      for (const [name, open] of [['blood', () => BloodEngine.open(bytes)], ['js', async () => new JsEngine(bytes)]]) {
        const add = (k, t) => (times[name][k] ??= []).push(performance.now() - t);
        const start = performance.now();
        const e = await open();
        pages[name] = [e.rows, e.header, e.read(0, 30)];
        add('load', start);
        // Blood starts in file order already.
        for (const [k, q, s] of steps) { const t = performance.now(); const n = e.view(q, s); pages[name].push(n, e.read(0, 30), e.read(n - 30, n)); add(k, t); }
        add('total', start);
        e.free();
      }
      same &&= JSON.stringify(pages.blood) === JSON.stringify(pages.js);
    }
    for (const t of Object.values(times)) for (const k in t) t[k] = +median(t[k]).toFixed(1);
    return { megabytes: +(bytes.length / 1e6).toFixed(1), same, ...times, ratio: +(times.js.total / times.blood.total).toFixed(2) };
  });
  console.log(JSON.stringify(result, null, 1));
} finally { await browser.close(); server.kill(); }

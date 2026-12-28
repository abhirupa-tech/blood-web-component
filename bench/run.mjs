// Compares <agentry-markdown> with Streamdown, plain JavaScript and react-markdown in Chromium.
//   node bench/run.mjs            one streaming run per setting, about four minutes
//   node bench/run.mjs --repeat 3 medians of three streaming runs
// Runs one thing at a time, because parallel work would distort the timings.
import { chromium, devices } from '@playwright/test';
import { execFileSync, fork } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { buildSetups, names } from './build.mjs';
import { root } from '../scripts/blood.mjs';

const at = process.argv.indexOf('--repeat');
const repeat = at > 0 ? +process.argv[at + 1] : 1;
const phone = (name) => { const { defaultBrowserType: _, ...rest } = devices[name]; return rest; };
const SETTINGS = [
  { id: 'cpu1', label: 'Laptop', cpu: 1, options: { viewport: { width: 1000, height: 800 } } },
  { id: 'cpu4', label: 'CPU 4× slower', cpu: 4, options: { viewport: { width: 1000, height: 800 } } },
  { id: 'cpu6', label: 'CPU 6× slower', cpu: 6, options: { viewport: { width: 1000, height: 800 } } },
  { id: 'android', label: 'Pixel 7, emulated, CPU 4× slower', cpu: 4, options: phone('Pixel 7') },
  { id: 'iphone', label: 'iPhone 15, emulated, CPU 4× slower', cpu: 4, options: phone('iPhone 15') },
];
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

const download = await buildSetups();
const server = fork(`${root}/test/server.mjs`, { env: { ...process.env, PORT: '4180' } });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch();
const setups = Object.fromEntries(names.map((n) => [n, { download: download[n] }]));
try {
  for (const { id, cpu, options } of SETTINGS) {
    for (let round = 0; round < repeat; round++) {
      // The setups take turns, so a busy moment on this machine doesn't hit only one of them.
      for (const name of names) {
        if (name === 'react-markdown' && !['cpu1', 'cpu4'].includes(id)) continue; // far behind already
        const context = await browser.newContext({ ...options, bypassCSP: true });
        const page = await context.newPage();
        page.on('pageerror', (e) => { throw e; });
        await page.goto('http://localhost:4180/bench/frame.html');
        if (name === 'streamdown') await page.addStyleTag({ url: '/bench/out/streamdown.css' });
        const cdp = await context.newCDPSession(page);
        await cdp.send('Performance.enable');
        const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
        await page.evaluate(async (name) => { globalThis.m = await import('/bench/measure.js'); globalThis.s = await m.open(name); }, name);
        const row = (setups[name][id] ??= {});
        const add = (k, v) => (row[k] ??= []).push(v);
        if (id === 'cpu1') {
          add('show4', await page.evaluate(() => m.show(s, 4_000, 25)));
          add('show100', await page.evaluate(() => m.show(s, 100_000, 7)));
        }
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
        const before = await busy();
        const result = await page.evaluate(() => m.stream(s));
        add('busy', Math.round(await busy() - before));
        add('updates', result.updates);
        add('worst', result.worst);
        // A long conversation: the same stream below 100 KB of earlier text.
        if ((id === 'cpu1' || id === 'android') && round === 0 && name !== 'react-markdown') add('long', (await page.evaluate(() => m.stream(s, 20_000, 100_000))).updates);
        console.error(`${id} ${name}`, JSON.stringify(result));
        await context.close();
      }
    }
  }
  for (const s of Object.values(setups)) for (const { id } of SETTINGS) for (const k in s[id] ?? {}) s[id][k] = median(s[id][k]);
  const { blood: b, streamdown: s } = setups;
  const target = (name, value, unit, goal, met) => ({ name, value: `${+value.toFixed(value < 10 ? 1 : 0)}${unit}`, goal, met });
  const targets = [
    target('Show 4 KB, against Streamdown', s.cpu1.show4 / b.cpu1.show4, '× faster', 'at least 2× faster', s.cpu1.show4 / b.cpu1.show4 >= 2),
    target('Show 100 KB, against Streamdown', s.cpu1.show100 / b.cpu1.show100, '× faster', 'at least 3× faster', s.cpu1.show100 / b.cpu1.show100 >= 3),
    target('Streaming on a 4× slower CPU, against Streamdown', (b.cpu4.updates / s.cpu4.updates - 1) * 100, '% more updates', 'at least 25% more', b.cpu4.updates / s.cpu4.updates >= 1.25),
    target('Browser busy while streaming, against Streamdown', (1 - b.cpu1.busy / s.cpu1.busy) * 100, '% less', 'at least 25% less', b.cpu1.busy / s.cpu1.busy <= 0.75),
    target('Download, against Streamdown’s smallest build', b.download, ` KB against ${Math.round(s.download)}`, 'smaller', b.download < s.download),
    ...SETTINGS.filter((x) => x.cpu === 4).map((x) => target(`Streaming: ${x.label}`, b[x.id].updates, ' updates/s', 'at least 30', b[x.id].updates >= 30)),
    target('Long conversation (100 KB before), laptop', b.cpu1.long, ' updates/s', 'at least 55', b.cpu1.long >= 55),
    target('Long conversation (100 KB before), Pixel 7 emulated', b.android.long, ' updates/s', 'at least 30', b.android.long >= 30),
  ];
  let commit = '';
  try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch {}
  const version = (n) => JSON.parse(readFileSync(`${root}/node_modules/${n}/package.json`, 'utf8')).version;
  const results = {
    date: new Date().toISOString().slice(0, 10), version: JSON.parse(readFileSync(`${root}/package.json`, 'utf8')).version, commit,
    browser: `Chromium ${browser.version()}`, machine: `${cpus().length} cores, ${cpus()[0]?.model.trim() || 'unknown processor'}`, repeat,
    versions: Object.fromEntries(['streamdown', 'react', 'react-markdown', 'marked', 'dompurify'].map((n) => [n, version(n)])),
    settings: SETTINGS.map(({ id, label }) => ({ id, label })), setups, targets,
  };
  mkdirSync(`${root}/results`, { recursive: true });
  writeFileSync(`${root}/results/bench.json`, `${JSON.stringify(results, null, 2)}\n`);
  console.table(Object.fromEntries(names.map((n) => [n, { 'KB': setups[n].download, '4 KB ms': setups[n].cpu1.show4, '100 KB ms': setups[n].cpu1.show100, ...Object.fromEntries(SETTINGS.flatMap(({ id }) => [[`${id} upd/s`, setups[n][id]?.updates], [`${id} busy`, setups[n][id]?.busy]])), 'long': setups[n].cpu1.long, 'long phone': setups[n].android?.long }])));
  console.table(targets);
} finally { await browser.close(); server.kill(); }

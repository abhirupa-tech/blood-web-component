// Milestone 0 gate: are numbered instructions at least as fast as handing the browser HTML?
// The HTML route is measured without any sanitising or policy checks, so it is the best case for HTML.
import { chromium } from '@playwright/test';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const server = fork(fileURLToPath(new URL('../test/server.mjs', import.meta.url)), { env: { ...process.env, PORT: '4180' } });
await new Promise((r) => setTimeout(r, 400));
const browser = await chromium.launch();
try {
  for (const cpu of [1, 4]) {
    // bypassCSP lets the comparison write innerHTML, which the library never does.
    const page = await browser.newPage({ bypassCSP: true });
    await page.goto('http://localhost:4180/bench/frame.html');
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    console.log(`CPU ${cpu}x`, JSON.stringify(await page.evaluate(async () => {
      const { makeDoc } = await import('/bench/docs.js');
      await import('/dist/markdown.js');
      const main = document.querySelector('#main');
      const el = document.createElement('agentry-markdown');
      main.append(el);
      el.value = 'x';
      await new Promise((r) => setTimeout(r, 300));
      const content = el.shadowRoot.querySelector('.content');
      const stats = (a) => { a.sort((x, y) => x - y); return { median: +a[a.length >> 1].toFixed(2), p95: +a[Math.floor(a.length * 0.95)].toFixed(2), worst: +a.at(-1).toFixed(2) }; };
      const time = (f, n) => stats(Array.from({ length: n }, () => { const t = performance.now(); f(); return performance.now() - t; }));
      const out = {};
      for (const [name, size, n] of [['4KB', 4e3, 40], ['100KB', 1e5, 12]]) {
        const doc = makeDoc(size);
        el.value = doc;
        const html = content.innerHTML;
        const host = document.createElement('div');
        main.append(host);
        out[name] = {
          instructions: time(() => { el.value = doc; el.offsetHeight; }, n),
          htmlOnly: time(() => { const t = document.createElement('template'); t.innerHTML = html; host.replaceChildren(t.content); host.offsetHeight; }, n),
        };
        host.remove();
      }
      // Streaming: the cost of one update when 100 KB is already on the page.
      let due;
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = (f) => { due = f; return 0; };
      const long = makeDoc(1e5), more = makeDoc(2e4, 9);
      el.reset(); el.append(long); due(0); el.offsetHeight;
      const pure = [], layout = [];
      for (let i = 0; i < more.length; i += 50) {
        el.append(more.slice(i, i + 50));
        const t = performance.now(); due(0); const u = performance.now(); el.offsetHeight;
        pure.push(u - t); layout.push(performance.now() - t);
      }
      out.update = stats(pure); out.updateWithLayout = stats(layout);
      window.requestAnimationFrame = raf;
      return out;
    })));
    await page.close();
  }
} finally { await browser.close(); server.kill(); }

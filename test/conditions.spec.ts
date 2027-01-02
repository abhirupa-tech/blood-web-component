import { devices, type Page } from '@playwright/test';
import { makeDoc } from '../bench/docs.js';
import { expect, settled, test } from './helpers.ts';

/** Chromium can emulate slow networks and processors. */

async function slow(page: Page, kbps: number, latency: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const bytes = (kbps * 1000) / 8;
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: bytes, uploadThroughput: bytes });
}

/** Reads a streamed reply into the element, as an app would, and notes what a reader could see. */
async function chat(page: Page, query: string): Promise<{ first: number; shrank: boolean; moved: boolean; stalls: number; failed: boolean }> {
  return page.evaluate(async (query) => {
    const el = document.createElement('agentry-markdown');
    document.querySelector('#main')!.replaceChildren(el);
    const content = el.shadowRoot!.querySelector('.content')!;
    const out = { first: 0, shrank: false, moved: false, stalls: 0, failed: false };
    let done = false, seen = 0, received = 0, waiting = 0, top: number | null = null;
    const start = performance.now();
    const watch = () => {
      const length = content.textContent!.length;
      if (length && !out.first) out.first = performance.now() - start;
      // Formatting removes Markdown's own characters, so allow for those.
      if (length < seen * 0.6) out.shrank = true;
      seen = Math.max(seen, length);
      waiting = received && !length ? waiting + 1 : 0;
      if (waiting > 3) out.stalls++;
      // Once formatted, the start of the reply must stay where it is.
      const heading = content.querySelector('h2')?.getBoundingClientRect().top ?? null;
      if (top !== null && heading !== top) out.moved = true;
      top = heading;
      if (!done) requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    try {
      const reader = (await fetch(`/reply?${query}`)).body!.pipeThrough(new TextDecoderStream()).getReader();
      for (let r = await reader.read(); !r.done; r = await reader.read()) { received += r.value.length; el.append(r.value); }
    } catch { out.failed = true; el.incomplete = true; }
    el.finish();
    done = true;
    return out;
  }, query);
}
const headings = (page: Page) => page.locator('agentry-markdown').getByRole('heading').count();
const wanted = (bytes: number) => makeDoc(bytes).match(/^## /gm)!.length;

for (const [name, kbps, latency] of [['1.6 Mbps, 150 ms delay', 1600, 150], ['400 kbps, 400 ms delay', 400, 400]] as const) {
  test(`slow network, ${name}: text is readable as it arrives`, async ({ strict: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can emulate this');
    await page.evaluate(() => import('/dist/markdown.js' as string));
    await slow(page, kbps, latency);
    const seen = await chat(page, 'bytes=6000');
    expect(seen).toMatchObject({ shrank: false, moved: false, stalls: 0, failed: false });
    expect(seen.first).toBeLessThan(latency * 4 + 500); // before the module has arrived
    await settled(page);
    expect(await headings(page)).toBe(wanted(6000));
  });
}

test('lost connection during the module download: text stays, and formatting follows when it returns', async ({ strict: page }) => {
  await page.route('**/md.wasm', (r) => r.abort());
  await page.evaluate(() => import('/dist/markdown.js' as string));
  await chat(page, 'bytes=3000&gap=5');
  const el = page.locator('agentry-markdown');
  await expect(el.locator('.source')).toContainText('## Section 1');
  await page.unroute('**/md.wasm');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await settled(page);
  expect(await headings(page)).toBe(wanted(3000));
});

test('lost connection during a reply: received text stays and is marked as cut short', async ({ strict: page }) => {
  await page.evaluate(() => import('/dist/markdown.js' as string));
  const seen = await chat(page, 'bytes=6000&cut=12');
  expect(seen).toMatchObject({ failed: true, shrank: false });
  await settled(page);
  expect(await headings(page)).toBeGreaterThan(0);
  await expect(page.locator('agentry-markdown')).toContainText('stopped before it was finished');
});

test('uneven stream: long pauses and large bursts lose nothing and move nothing', async ({ strict: page }) => {
  await page.evaluate(() => import('/dist/markdown.js' as string));
  const seen = await chat(page, 'bytes=60000&chunk=15000&gap=700');
  expect(seen).toMatchObject({ shrank: false, moved: false, stalls: 0 });
  await settled(page);
  expect(await headings(page)).toBe(wanted(60_000));
});

test('6× slower processor: the page still responds while 100 KB streams in', async ({ strict: page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can emulate this');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const longest = await page.evaluate(async (doc) => {
    await import('/dist/markdown.js' as string);
    const el = document.createElement('agentry-markdown');
    document.querySelector('#main')!.replaceChildren(el);
    el.append(doc.slice(0, 80_000));
    await new Promise((r) => setTimeout(r, 2000));
    let longest = 0;
    for (let i = 80_000; i < doc.length; i += 200) {
      el.append(doc.slice(i, i + 200));
      const t = performance.now();
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      longest = Math.max(longest, performance.now() - t);
    }
    el.finish();
    return longest;
  }, makeDoc(100_000));
  test.info().annotations.push({ type: 'measured', description: `longest wait ${Math.round(longest)} ms` });
  expect(longest).toBeLessThan(500);
});

for (const name of ['Pixel 7', 'iPhone 15']) {
  test.describe(`${name} (emulated)`, () => {
    const { defaultBrowserType: _, ...device } = devices[name]!;
    test.use({ viewport: device.viewport, deviceScaleFactor: device.deviceScaleFactor, hasTouch: true });
    test('every component fits the screen', async ({ strict: page }) => {
      const wide = await page.evaluate(async (doc) => {
        await import('/dist/index.js' as string);
        const long = 'word'.repeat(80);
        const make: Record<string, (el: any) => void> = {
          'agentry-markdown': (el) => { el.value = `${doc}\n\n${long}\n\n| ${'a | '.repeat(12)}\n|${'---|'.repeat(12)}\n\n\`\`\`\n${long}\n\`\`\``; },
          'agentry-sources': (el) => { el.sources = [{ id: '1', title: long, url: `https://a.example/${long}` }]; },
          'agentry-diff': (el) => { el.oldText = `${long}\nb`; el.newText = `${long}x\nc`; el.mode = 'split'; },
          'agentry-reasoning': (el) => { el.value = long; el.open = true; },
          'agentry-json': (el) => { el.value = { [long]: long }; },
          'agentry-tool-call': (el) => { el.name = long; el.args = { long }; el.result = long; el.status = 'done'; },
          'agentry-request': (el) => { el.requests = [{ id: 'a', reason: 'input_required', message: long, responseSchema: { type: 'object', properties: { [long]: { type: 'string', title: long } } } }]; },
          'agentry-table': (el) => { void el.loadCsv(`${Array(8).fill(long).join(',')}\n${Array(8).fill(long).join(',')}`); },
          'agentry-message': (el) => { el.textContent = long; el.from = 'user'; },
          'agentry-composer': (el) => { el.value = long; el.attach = true; el.files = [new File([], `${long}.txt`)]; },
          'agentry-menu': (el) => { el.items = [{ id: 'a', label: long, note: long, hint: 'x' }]; el.open = true; },
          'agentry-thread': (el) => { el.append(long); },
        };
        const wide: string[] = [];
        for (const [tag, fill] of Object.entries(make)) {
          const el = document.createElement(tag);
          document.querySelector('#main')!.replaceChildren(el);
          fill(el);
          await new Promise((r) => setTimeout(r, 400));
          if (document.documentElement.scrollWidth > innerWidth || !el.offsetHeight) wide.push(`${tag} ${document.documentElement.scrollWidth}×${el.offsetHeight}`);
        }
        return wide;
      }, makeDoc(2000));
      expect(wide).toEqual([]);
    });
  });
}

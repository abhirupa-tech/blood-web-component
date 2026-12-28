import { createRequire } from 'node:module';
import { expect, html, mount, settled, test } from './helpers.ts';

const spec = createRequire(import.meta.url)('commonmark-spec') as { tests: { markdown: string }[] };

test('any chunking ends in the same page as setting the value', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const wrong = await page.evaluate(async (docs) => {
    let seed = 42;
    const random = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const el = document.querySelector('agentry-markdown')!;
    const content = el.shadowRoot!.querySelector('.content')!;
    // Render synchronously instead of once a frame, so thousands of steps finish quickly.
    let due: (() => void) | null = null;
    globalThis.requestAnimationFrame = (f) => { due = () => f(0); return 0; };
    const out: unknown[] = [];
    let steps = 0;
    for (const doc of docs) {
      el.value = doc;
      const want = content.innerHTML;
      el.reset();
      for (let i = 0; i < doc.length;) {
        const n = 1 + random(9);
        el.append(doc.slice(i, i + n));
        if (due) { due(); due = null; if (content.textContent) steps++; }
        i += n;
      }
      el.finish();
      if (content.innerHTML !== want) out.push([doc, want, content.innerHTML]);
    }
    return { out, steps };
  }, [
    ...spec.tests.map((t) => t.markdown.replaceAll('→', '\t')),
    // Neighbours affect each other, so also run the examples joined together.
    ...Array.from({ length: 40 }, (_, i) => spec.tests.slice(i * 16, i * 16 + 16).map((t) => t.markdown.replaceAll('→', '\t')).join('\n')),
    'a 👩‍👩‍👧 b 🎉🎉 **c 🎉** `🎉`\n\n| 🎉 | b |\n|---|---|\n| 🎉 | é |\n\n- [ ] 🎉\n- [x] b\n',
    'see [a]\n\nmore\n\n[a]: https://example.com\n\nend\n',
  ]);
  expect(wrong.out.slice(0, 3)).toEqual([]);
  expect(wrong.steps).toBeGreaterThan(5000);
});

test('text sent before the module loads is shown, then formatted', async ({ strict: page }) => {
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  await page.route('**/md.wasm', async (route) => { await gate; await route.continue(); });
  await mount(page, 'markdown', 'agentry-markdown');
  await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; el.append('**a'); el.append('b** <b>'); });
  await page.waitForFunction(() => document.querySelector('agentry-markdown')!.shadowRoot!.textContent!.includes('**ab** <b>'));
  release();
  await settled(page);
  expect(await html(page)).toBe('<p><strong>ab</strong> &lt;b&gt;</p>');
});

test('a failed download shows the text and recovers on retry', async ({ strict: page }) => {
  await page.route('**/md.wasm', (route) => route.abort());
  await mount(page, 'markdown', 'agentry-markdown', { value: '# hi' });
  await expect(page.locator('agentry-markdown .source')).toHaveText('# hi');
  await page.waitForTimeout(50);
  await page.unroute('**/md.wasm');
  await page.evaluate(() => { dispatchEvent(new Event('online')); });
  await settled(page);
  expect(await html(page)).toBe('<h1>hi</h1>');
});

test('a changed module file is refused', async ({ page }) => {
  await page.route('**/md.wasm', async (route) => {
    const r = await route.fetch();
    const b = await r.body();
    b[b.length - 1]! ^= 1;
    await route.fulfill({ response: r, body: b });
  });
  await page.goto('/test/page.html');
  await mount(page, 'markdown', 'agentry-markdown', { value: '# hi' });
  await page.waitForTimeout(300);
  await expect(page.locator('agentry-markdown .source')).toHaveText('# hi');
});

test('selection, scroll and nodes survive while text streams in', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const same = await page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    const el = document.querySelector('agentry-markdown')!;
    el.reset();
    el.append('first paragraph\n\nsecond grows');
    await frame(); await frame();
    const content = el.shadowRoot!.querySelector('.content')!;
    const [first, second] = [content.children[0]!, content.children[1]!.firstChild!];
    for (let i = 0; i < 20; i++) { el.append(' more'); await frame(); await frame(); }
    return first === content.children[0] && second === content.children[1]!.firstChild && second.nodeValue!.endsWith('more more');
  });
  expect(same).toBe(true);
});

test('text appended after finish() keeps what came before', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: '# a\n\nb' });
  await settled(page);
  await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; el.append('c'); el.finish(); });
  expect(await html(page)).toBe('<h1>a</h1><p>bc</p>');
});

test('moving the element keeps its content', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown');
  await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; el.append('# a'); });
  await settled(page);
  await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; const s = document.createElement('section'); document.body.append(s); s.append(el); el.append('b'); el.finish(); });
  expect(await html(page)).toBe('<h1>ab</h1>');
});

test('a stopped reply is marked', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'half' });
  await page.evaluate(() => { document.querySelector('agentry-markdown')!.incomplete = true; });
  await expect(page.locator('agentry-markdown .notice')).toHaveText('This message stopped before it was finished.');
});

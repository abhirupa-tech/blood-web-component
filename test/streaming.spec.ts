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
    el.smooth = false; // text shows as it arrives, so each step can be compared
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
    el.smooth = false;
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
  await expect.poll(() => html(page)).toBe('<h1>a</h1><p>bc</p>');
});

test('moving the element keeps its content', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown');
  await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; el.append('# a'); });
  await settled(page);
  await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; const s = document.createElement('section'); document.body.append(s); s.append(el); el.append('b'); el.finish(); });
  await expect.poll(() => html(page)).toBe('<h1>ab</h1>');
});

test('a stopped reply is marked', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'half' });
  await page.evaluate(() => { document.querySelector('agentry-markdown')!.incomplete = true; });
  await expect(page.locator('agentry-markdown .notice')).toHaveText('This message stopped before it was finished.');
});

/** Sends `text` in uneven bursts and notes what is on the page in every frame. */
const burst = (page: import('@playwright/test').Page, text: string, gap = 60) => page.evaluate(async ([text, gap]) => {
  const el = document.querySelector('agentry-markdown')!, content = el.shadowRoot!.querySelector('.content') as HTMLElement;
  el.reset();
  const seen: string[] = [];
  let watching = true;
  const watch = () => { seen.push(content.innerText); if (watching) requestAnimationFrame(watch); };
  watch();
  for (let i = 0, n = 0; i < text.length; n++) {
    const size = [3, 19, 7, 26, 1][n % 5]!;
    el.append(text.slice(i, i += size));
    await new Promise((r) => setTimeout(r, gap * (0.5 + (n % 3) / 2)));
  }
  el.finish();
  while (content.ariaBusy !== 'false') await new Promise(requestAnimationFrame);
  watching = false;
  return { seen: [...new Set(seen)], busy: content.ariaBusy, html: content.innerHTML };
}, [text, gap] as const);

test('arriving text flows in: no raw markup, nothing taken back, and the right page at the end', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const text = '## Order 1042\n\nIt arrived **12 days ago**, and [returns](https://example.com/returns) are open for `30 days`.\n- To the *original* card\n- In three days\n\n| Item | Paid |\n| --- | ---: |\n| Coat hook | €25 |\n| Tea set | €15 |\n\nThe full **€40** 👩‍👩‍👧 goes back.';
  const { seen, html: shown } = await burst(page, text);
  expect(seen.length).toBeGreaterThan(10);
  expect(seen.filter((t) => /[*`|[\]#]|---/.test(t))).toEqual([]);
  const letters = seen.map((t) => t.replace(/\s/g, ''));
  for (let i = 1; i < letters.length; i++) expect(letters[i]!.startsWith(letters[i - 1]!)).toBe(true);
  await page.evaluate((text) => { document.querySelector('agentry-markdown')!.value = text; }, text);
  expect(shown).toBe(await html(page));
});

test('unfinished markup stays hidden through a pause, and shows as text if it never closes', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; el.reset(); el.append('Wait for **this'); });
  await expect.poll(() => html(page)).toBe('<p>Wait for </p>');
  await page.waitForTimeout(800);
  expect(await html(page)).toBe('<p>Wait for </p>');
  await page.evaluate(() => document.querySelector('agentry-markdown')!.finish());
  await expect.poll(() => html(page)).toBe('<p>Wait for **this</p>');
});

test('one letter at a time, no raw markup shows and nothing is taken back', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const wrong = await page.evaluate((docs) => {
    const el = document.querySelector('agentry-markdown')!, content = el.shadowRoot!.querySelector('.content')!;
    let due: (() => void) | null = null;
    globalThis.requestAnimationFrame = (f) => { due = () => f(0); return 0; };
    el.smooth = false;
    // What a reader sees: each letter with the elements around it, without spaces.
    const look = () => {
      const out: string[] = [], walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        let around = '';
        for (let n = walk.currentNode.parentElement; n && n !== content; n = n.parentElement) around += n.localName + ' ';
        for (const c of walk.currentNode.nodeValue!.replace(/\s/g, '')) out.push(around + c);
      }
      return out;
    };
    const out: unknown[] = [];
    for (const doc of docs) {
      el.value = doc;
      const end = look();
      el.reset();
      for (let i = 0; i < doc.length; i++) {
        el.append(doc[i]!);
        due?.(); due = null;
        const now = look();
        if (now.some((c, k) => c !== end[k])) { out.push([doc.slice(0, i + 1), content.innerHTML]); break; }
      }
      el.finish();
    }
    return out;
  }, [
    '# A **bold** title\n\nText with *one*, ***three***, _under_, ~~gone~~ and **bold with *more* inside**.\n\nNext **Note:** here, **中文** and 🎉 **yes**.\n',
    'A [link](https://e.test/a_(b) "the *title*") and <https://e.test/x>, [1] or [a note]. Done!\n',
    '- one\n- **two**\n  - `three`\n- [x] done\n- [ ] not\n\n1. a\n2. b\n\n> quoted *text*\n> goes on\n\n---\n\nend',
    'Run `npm i`:\n\n```sh\nnpm i # *all*\n- x\n```\n\n~~~\n``\n~~~\n\nThen ``a ` b``.\n',
    'Before\n\n| a | **b** |\n|:--|---|\n| `x` | [y](/z) |\n| 1 | -2 |\n\nafter',
    '2 * 3 = 6, 2*3, snake_case_name, a < b, AT&T, x & y, ~5 minutes, f(x)[0], it\\*s &amp; 50%. 1986\n\n2024 was fine\n',
  ]);
  expect(wrong).toEqual([]);
});

test('people who prefer less motion get text as it arrives', async ({ strict: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  expect(await page.evaluate(() => { const el = document.querySelector('agentry-markdown')!; el.reset(); el.append('a **b** c'); el.finish(); return el.shadowRoot!.querySelector('.content')!.innerHTML; })).toBe('<p>a <strong>b</strong> c</p>');
});

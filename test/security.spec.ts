import { expect, html, mount, settled, test } from './helpers.ts';

const HOSTILE = [
  '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<iframe src="https://evil.example"></iframe>',
  '<svg onload=alert(1)>', '[x](javascript:alert(1))', '[x](JaVaScRiPt:alert(1))', '[x](java&#115;cript:alert(1))',
  '[x](&#x6A;avascript:alert(1))', '[x](data:text/html,<script>alert(1)</script>)', '[x](vbscript:x)', '[x](blob:x)', '[x](file:///etc/passwd)',
  '[x](//evil.example)', '[x](/admin/delete)', '[x](https://user:pass@evil.example)', '[x](https://good.example@evil.example/)',
  '[x](https:\\\\evil.example)', '[x](https://%65vil.example)', '[x](http://127.1/)', '[x](https://ｅvil.example)', '[x](<https://evil.example/ a>)',
  '![x](https://evil.example/p.png?secret=1)', '![x][r]\n\n[r]: https://evil.example/p.png', '![x](data:image/svg+xml,<svg onload=alert(1)>)', '![x](/local.png)',
  '<a href="https://evil.example" ping="https://evil.example">x</a>', '<style>*{background:url(https://evil.example)}</style>', '<form action="https://evil.example"><input name=password></form>',
  '<javascript:alert(1)>', '```"onload=alert(1)\nx\n```', '[x](https://a.example "\\" onclick=alert(1) x=\\"")', '<meta http-equiv=refresh content="0;url=https://evil.example">',
  '| <img src=x onerror=alert(1)> |\n|---|\n| [x](javascript:alert(1)) |', '\u202etxt.exe', 'a\u0000b', '# <b onmouseover=alert(1)>x</b>',
];

test('hostile content runs nothing and requests nothing', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const found = await page.evaluate(async (list) => {
    const el = document.querySelector('agentry-markdown')!;
    const root = el.shadowRoot!.querySelector('.content')!;
    const allowed = new Set('P H1 H2 H3 H4 H5 H6 BLOCKQUOTE UL OL LI PRE CODE DIV TABLE THEAD TBODY TR TH TD EM STRONG DEL A SPAN BR HR'.split(' '));
    const attributes = new Set('class role tabindex data-language start scope aria-label href target rel title data-host'.split(' '));
    const bad: string[] = [];
    const check = (from: string) => {
      for (const n of root.querySelectorAll('*')) {
        if (!allowed.has(n.tagName)) bad.push(`${from}: <${n.tagName}>`);
        for (const a of n.attributes) if (!attributes.has(a.name)) bad.push(`${from}: ${a.name}`);
        if (n instanceof HTMLAnchorElement && n.hasAttribute('href') && !/^https:\/\/a\.example\//.test(n.href)) bad.push(`${from}: href ${n.href}`);
        if (n instanceof HTMLElement && n.click) n.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      }
    };
    for (const s of list) {
      el.value = s; check(s);
      el.reset(); for (const c of s) { el.append(c); } await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); check(`stream ${s}`); el.finish(); check(`finish ${s}`);
    }
    el.value = list.join('\n\n'); check('all');
    await new Promise((r) => setTimeout(r, 200));
    return bad;
  }, HOSTILE);
  expect(found).toEqual([]);
});

test('links show their real host, and the app can cancel them', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: '[my bank](https://evil.example/x) <https://a.example/>' });
  await settled(page);
  expect(await html(page)).toBe('<p><a href="https://evil.example/x" target="_blank" rel="noopener noreferrer nofollow" data-host="evil.example">my bank</a> <a href="https://a.example/" target="_blank" rel="noopener noreferrer nofollow">https://a.example/</a></p>');
  await page.evaluate(() => { document.addEventListener('agentry-link', (e) => { (globalThis as any).link = (e as CustomEvent).detail; e.preventDefault(); }); });
  await page.locator('agentry-markdown a').first().click();
  expect(await page.evaluate(() => (globalThis as any).link)).toEqual({ href: 'https://evil.example/x', host: 'evil.example' });
  expect(page.context().pages().length).toBe(1);
});

test('links in the last block are inactive until the stream moves on', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const seen = await page.evaluate(async () => {
    const el = document.querySelector('agentry-markdown')!;
    const frames = async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); };
    const count = () => el.shadowRoot!.querySelectorAll('a[href]').length;
    el.reset();
    el.smooth = false;
    el.append('[a](https://a.example)'); await frames(); const first = count();
    el.append('\n\nnext [b](https://b.example)'); await frames(); const second = count();
    el.finish();
    return [first, second, count()];
  });
  expect(seen).toEqual([0, 1, 2]);
});

test('images load only from allowed hosts, and blocked ones are reported once without their path', async ({ page }) => {
  const requests: string[] = [];
  await page.goto('/test/page.html');
  page.on('request', (r) => requests.push(r.url()));
  await page.evaluate(() => { (globalThis as any).blocked = []; document.addEventListener('agentry-blocked', (e) => (globalThis as any).blocked.push((e as CustomEvent).detail)); });
  await mount(page, 'markdown', 'agentry-markdown', { urlPolicy: { images: ['*.good.example'] }, value: '![cat](https://cdn.good.example/c.png) ![dog](https://evil.example/d.png?secret=1) ![dog](https://evil.example/d.png?secret=1) ![x](https://good.example.evil.example/)' });
  await settled(page);
  await expect(page.locator('agentry-markdown .blocked').first()).toHaveText('Image not loaded: dog (evil.example)');
  expect(await page.locator('agentry-markdown img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).src))).toEqual(['https://cdn.good.example/c.png']);
  expect(requests.filter((r) => r.includes('evil'))).toEqual([]);
  expect(await page.evaluate(() => (globalThis as any).blocked)).toEqual([{ kind: 'image', host: 'evil.example' }, { kind: 'image', host: 'good.example.evil.example' }]);
});

test('only supplied sources become citations', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { sources: [{ id: '1', title: '<b>One</b>', url: 'https://a.example' }], value: 'Fact [1], claim [2], `code [1]` and [link [1]](https://a.example).\n\n- item [1]' });
  await settled(page);
  await expect(page.locator('agentry-markdown .cite')).toHaveCount(2);
  await expect(page.locator('agentry-markdown .cite').first()).toHaveAccessibleName('Source 1: <b>One</b>');
  const id = await page.evaluate(() => new Promise((r) => { document.addEventListener('agentry-cite', (e) => r((e as CustomEvent).detail.id)); (document.querySelector('agentry-markdown')!.shadowRoot!.querySelector('.cite') as HTMLElement).click(); }));
  expect(id).toBe('1');
});

test('very long and deeply nested documents stay usable', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const times = await page.evaluate(() => {
    const el = document.querySelector('agentry-markdown')!;
    const run = (s: string) => { const t = performance.now(); el.value = s; return [Math.round(performance.now() - t), el.shadowRoot!.querySelectorAll('*').length, el.shadowRoot!.querySelector('.notice')!.textContent!.length > 0]; };
    return {
      quotes: run('>'.repeat(50000) + 'x'), lists: run(Array.from({ length: 2000 }, (_, i) => ' '.repeat(i) + '- a').join('\n')),
      stars: run('*a **b '.repeat(20000)), brackets: run('['.repeat(50000)), links: run('[a]('.repeat(20000)), ticks: run(Array.from({ length: 600 }, (_, i) => '`'.repeat(i)).join(' ')),
      cells: run('|'.repeat(1001) + '\n' + '|-'.repeat(1000) + '|\n' + '|\n'.repeat(3000)), long: run('a'.repeat(2.5e6)),
      references: run('[a]: https://a.example/' + 'x'.repeat(50000) + '\n\n' + '[a] '.repeat(5000)),
    };
  });
  for (const [name, [ms]] of Object.entries(times)) expect(ms, name).toBeLessThan(3000);
  expect(times.long[2]).toBe(true);
  // A table of 3 million empty cells stops at the output limit and says so.
  expect(times.cells[1]).toBeGreaterThan(1000);
  expect(times.cells[1]).toBeLessThan(600_000);
  expect(times.cells[2]).toBe(true);
});

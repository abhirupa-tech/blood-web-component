import type { Page } from '@playwright/test';
import { expect, mount, test } from './helpers.ts';

async function diff(page: Page, props: Record<string, unknown>) {
  await page.evaluate(() => { (globalThis as any).ready = new Promise((r) => document.addEventListener('agentry-diff-ready', (e) => r((e as CustomEvent).detail), { once: true })); });
  await mount(page, 'diff', 'agentry-diff', props);
  return page.evaluate(() => (globalThis as any).ready);
}

test('shows changes with counts, numbers and marked words', async ({ strict: page }) => {
  expect(await diff(page, { oldText: 'a\nlet x = 1;\nb\n', newText: 'a\nlet x = 2;\nb\nc\n' })).toEqual({ added: 2, deleted: 1 });
  const el = page.locator('agentry-diff');
  await expect(el.locator('.summary')).toHaveText('2 added, 1 removed');
  await expect(el.locator('.code')).toHaveText(['a', 'let x = 1;', 'let x = 2;', 'b', 'c']);
  await expect(el.locator('mark')).toHaveText(['1', '2']);
  expect(await el.locator('.n').evaluateAll((l) => l.map((n) => (n as HTMLElement).dataset.n ?? ''))).toEqual(['1', '1', '2', '', '', '2', '3', '3', '', '4']);
});

test('rebuilding both files from the page gives the inputs', async ({ strict: page }) => {
  await mount(page, 'diff', 'agentry-diff');
  const wrong = await page.evaluate(async () => {
    let seed = 1;
    const random = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const el = document.querySelector('agentry-diff')!;
    const parts = ['a', 'b ', 'é', '😀', 'foo(bar)', '\t', '', ' = ', '日本', 'x_1'];
    const line = () => Array.from({ length: random(6) }, () => parts[random(parts.length)]).join('');
    const out: unknown[] = [];
    for (const mode of ['unified', 'split'] as const) for (let i = 0; i < 60; i++) {
      const a = Array.from({ length: random(30) }, line);
      const b = a.flatMap((l) => (random(4) ? [l] : random(2) ? [] : [line(), l + line()]));
      const ready = new Promise((r) => el.addEventListener('agentry-diff-ready', r, { once: true }));
      Object.assign(el, { mode, oldText: a.join('\n'), newText: b.join('\n'), context: Infinity });
      await ready;
      const text = (cells: Iterable<Element>) => [...cells].map((c) => { const k = c.cloneNode(true) as Element; k.querySelector('.eol')?.remove(); return k.textContent; }).join('\n');
      const rows = [...el.shadowRoot!.querySelectorAll('.row')];
      const [old, now] = mode === 'split'
        ? [rows.map((r) => r.children[1]!), rows.map((r) => r.children[3]!)]
        : [rows.map((r) => r.children[2]!), rows.map((r) => r.children[2]!)];
      const gotA = text(old.filter((c) => !c.matches('.add, .none'))), gotB = text(now.filter((c) => !c.matches('.del, .none')));
      const trim = (s: string) => s.replace(/\n$/, ''); // a final line ending isn't a row
      if (gotA !== trim(a.join('\n')) || gotB !== trim(b.join('\n'))) out.push([mode, a, b, gotA, gotB]);
    }
    return out;
  });
  expect(wrong.slice(0, 2)).toEqual([]);
});

test('hidden characters are labelled, and markup is text', async ({ strict: page }) => {
  await diff(page, { oldText: '', newText: 'if (admin\u202e) {}\u200b\n<img src=x onerror=alert(1)>\n\u{e0068}\u{e0069}\n👩‍👩‍👧\r\n' });
  const el = page.locator('agentry-diff');
  await expect(el.locator('.hidden')).toHaveText(['right-to-left override', 'zero-width space', 'hidden text: hi', 'CR']);
  await expect(el.locator('.code').nth(1)).toHaveText('<img src=x onerror=alert(1)>');
  await expect(el.locator('img')).toHaveCount(0);
});

test('hidden lines can be shown', async ({ strict: page }) => {
  const old = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
  await diff(page, { oldText: old, newText: old.replace('line 15', 'line X') });
  const el = page.locator('agentry-diff');
  await expect(el.locator('.gap')).toHaveText(['12 unchanged linesShow all', '11 unchanged linesShow all']);
  await el.getByRole('button').first().click();
  await expect(el.locator('.row')).toHaveCount(31);
});

test('large unrelated files never block the page for long', async ({ strict: page, browserName }) => {
  await mount(page, 'diff', 'agentry-diff', { oldText: 'x', newText: 'y' });
  await page.waitForTimeout(200);
  const r = await page.evaluate(async () => {
    const el = document.querySelector('agentry-diff')!;
    const file = (s: string) => Array.from({ length: 10000 }, (_, i) => `${s} ${(i * 7919) % 10007} const value = ${s.length * i};`).join('\n');
    const files = { oldText: file('alpha'), newText: file('beta') }; // before the clock starts
    const ready = new Promise((r) => el.addEventListener('agentry-diff-ready', r, { once: true }));
    let last = performance.now(), worst = 0, done = false;
    const tick = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (!done) setTimeout(tick, 0); };
    tick();
    const t = performance.now();
    Object.assign(el, files);
    await ready;
    done = true;
    return { worst: Math.round(worst), total: Math.round(performance.now() - t), rows: el.shadowRoot!.querySelectorAll('.row').length };
  });
  test.info().annotations.push({ type: 'timing', description: JSON.stringify(r) });
  expect(r.rows).toBe(20000);
  // The target is for Chromium. The others only guard against a real freeze on CI's slower machines.
  expect(r.worst).toBeLessThan(browserName === 'chromium' ? 100 : 250);
});

test('files over the limit get a message', async ({ strict: page }) => {
  await mount(page, 'diff', 'agentry-diff', { oldText: 'x\n'.repeat(60_000), newText: '' });
  await expect(page.locator('agentry-diff .summary')).toHaveText('These files are too large to compare here.');
});

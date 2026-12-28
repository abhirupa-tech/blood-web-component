import { entries, inexact, pretty } from '../src/shell/scan.ts';
import { expect, mount, test } from './helpers.ts';

test('the scanner reads any JSON the way JSON.parse does', () => {
  let seed = 3;
  const random = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const make = (depth: number): unknown => {
    const kind = random(depth > 4 ? 5 : 8);
    if (kind < 5) return [random(1000) / 7, 'a"\\,]}{[:' + '\\'.repeat(random(4)), null, true, ''][kind];
    const n = random(5);
    return kind === 5 ? Object.fromEntries(Array.from({ length: n }, (_, i) => [`k"${i}\\`, make(depth + 1)])) : Array.from({ length: n }, () => make(depth + 1));
  };
  const check = (text: string, start: number, value: unknown) => {
    if (typeof value !== 'object' || value === null) return;
    const list = entries(text, start);
    const want = Object.entries(value);
    expect(list.length).toBe(want.length);
    list.forEach((e, i) => {
      if (!Array.isArray(value)) expect(JSON.parse(e.key!)).toBe(want[i]![0]);
      const v = want[i]![1];
      expect(JSON.parse(text.slice(e.start, e.end))).toEqual(v);
      expect(e.count).toBe(typeof v === 'object' && v !== null ? Object.keys(v).length : -1);
      check(text, e.start, v);
    });
  };
  for (let i = 0; i < 400; i++) {
    const value = [make(0)];
    for (const space of [0, 2]) { const text = JSON.stringify(value, null, space); check(text, 0, value); expect(pretty(text)).toBe(JSON.stringify(value, null, 2)); }
  }
});

test('edits that would change values are refused', () => {
  expect(inexact('{"a":[1,-0,1.5,1e10,9007199254740992,"12345678901234567890"]}')).toBeNull();
  expect(inexact('{"a":12345678901234567890}')).toContain('12345678901234567890');
  expect(inexact('{"a":0.12345678901234567890}')).toContain('too precise');
  expect(inexact('[{"a":1,"\\u0061":2}]')).toContain('twice');
});

test('values show exactly as sent', async ({ strict: page }) => {
  await mount(page, 'json', 'agentry-json', { value: '{"b": 12345678901234567890, "2": 1.0, "1": 1e3, "b": "https://evil.example <b>", "c": [], "d": {"x": [1]}}' });
  const el = page.locator('agentry-json');
  await expect(el.locator('.leaf')).toHaveText(['"b": 12345678901234567890', '"2": 1.0', '"1": 1e3', '"b": "https://evil.example <b>"', '"c": []']);
  await expect(el.locator('a, b')).toHaveCount(0);
  await expect(el.locator('details')).toHaveCount(2);
  await el.getByText('"d"').click();
  await expect(el.locator('summary')).toHaveText(['{ 6 keys }', '"d": { 1 key }', '"x": [ 1 item ]']);
});

test('invalid JSON is text', async ({ strict: page }) => {
  await mount(page, 'json', 'agentry-json', { value: '{"a": <img src=x>' });
  await expect(page.locator('agentry-json pre')).toHaveText('{"a": <img src=x>');
  expect(await page.evaluate(() => document.querySelector('agentry-json')!.error)).toBeTruthy();
});

test('large and deep data opens quickly and says what is left out', async ({ strict: page, browserName }) => {
  await mount(page, 'json', 'agentry-json');
  const ms = await page.evaluate(() => {
    const el = document.querySelector('agentry-json')!;
    const text = JSON.stringify(Array.from({ length: 45_000 }, (_, i) => ({ id: i, name: `Item ${i}`, tags: ['a', 'b'], text: 'x'.repeat(50) })));
    const t = performance.now();
    el.value = text;
    el.offsetHeight;
    return [performance.now() - t, text.length];
  });
  expect(ms[1]).toBeGreaterThan(4_500_000);
  expect(ms[0]).toBeLessThan(browserName === 'chromium' ? 150 : 400); // the target is for Chromium
  const el = page.locator('agentry-json');
  await expect(el.locator('.items > details')).toHaveCount(500);
  await el.getByRole('button', { name: 'Show 500 more of 44,500' }).click();
  await expect(el.locator('.items > details')).toHaveCount(1000);
  await page.evaluate(() => { const e = document.querySelector('agentry-json')!; e.value = '['.repeat(5000) + '1' + ']'.repeat(5000); });
  for (let i = 0; i < 101; i++) await page.evaluate(() => { for (const d of document.querySelector('agentry-json')!.shadowRoot!.querySelectorAll('details')) d.open = true; return new Promise((r) => setTimeout(r)); });
  await expect(el.locator('.notice')).toHaveText('Data nested deeper than 100 levels is not shown.');
});

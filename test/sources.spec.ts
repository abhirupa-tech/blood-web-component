import { expect, mount, test } from './helpers.ts';

const six = Array.from({ length: 6 }, (_, i) => ({ id: String(i + 1), title: `Source ${i + 1}`, url: `https://s${i + 1}.example/page` }));

test('each pill names its source and real website, and an unsafe one is not a link', async ({ strict: page }) => {
  await mount(page, 'sources', 'agentry-sources', { sources: [
    { id: '1', title: 'Handbook', url: 'https://example.com/a/b?c=1' }, { id: '2', title: 'my-bank.example', url: 'https://evil.example/' }, { id: '3', title: 'Bonus', url: 'javascript:alert(1)' }, { id: '4', title: '', url: 'https://a.example/' },
  ] });
  const links = page.getByRole('link');
  await expect(links).toHaveCount(3);
  await expect(links.nth(0)).toHaveAccessibleName('1 Handbook example.com');
  await expect(links.nth(0)).toHaveAttribute('title', 'Handbook\nhttps://example.com/a/b?c=1');
  await expect(links.nth(1)).toHaveAccessibleName('2 my-bank.example evil.example');
  await expect(links.nth(2)).toHaveAccessibleName('4 Untitled a.example');
  await expect(page.locator('li').nth(2)).toHaveText('3 Bonus Link blocked');
});

test('a long website address is never shortened', async ({ strict: page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await mount(page, 'sources', 'agentry-sources', { sources: [{ id: '1', title: 'word '.repeat(60), url: `https://bank.example.${'login.'.repeat(20)}evil.example/` }] });
  const fits = await page.locator('.host').evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); const t = r.getBoundingClientRect(), p = el.closest('.pill')!.getBoundingClientRect(); return [t.right <= p.right + 1, t.bottom <= p.bottom + 1, el.scrollWidth <= el.clientWidth, p.right <= innerWidth]; });
  expect(fits).toEqual([true, true, true, true]);

  // When the title can give way instead, the host stays on one line.
  await page.evaluate(() => { document.querySelector('agentry-sources')!.sources = [{ id: '1', title: 'How refunds are paid', url: 'https://pay.example.com/' }, { id: '2', title: 'A', url: 'https://a.example/' }]; });
  const [a, b] = await page.locator('.host').evaluateAll((all) => all.map((el) => (el as HTMLElement).offsetHeight));
  expect(a).toBe(b);
});

test('more than five sources fold, and open by button or by citation', async ({ strict: page }) => {
  await mount(page, 'sources', 'agentry-sources', { sources: six.slice(0, 5) });
  await expect(page.getByRole('link')).toHaveCount(5);
  await page.evaluate((s) => { document.querySelector('agentry-sources')!.sources = s; }, six);
  await expect(page.getByRole('link')).toHaveCount(4);
  await page.getByRole('button', { name: 'Show 2 more sources' }).click();
  await expect(page.getByRole('link')).toHaveCount(6);
  await expect(page.getByRole('link').nth(4)).toBeFocused();
  await expect(page.getByRole('button')).toHaveCount(0);

  await page.evaluate((s) => { const el = document.querySelector('agentry-sources')!; el.sources = []; el.sources = s; }, six);
  await expect(page.getByRole('link')).toHaveCount(4);
  await page.evaluate(() => document.querySelector('agentry-sources')!.show('6'));
  await expect(page.getByRole('link').nth(5)).toBeFocused();
  await expect(page.locator('li.current')).toHaveText(/Source 6/);
});

test('the app can cancel opening a source', async ({ strict: page }) => {
  await mount(page, 'sources', 'agentry-sources', { sources: six.slice(0, 1) });
  const got = await page.evaluate(() => new Promise((r) => {
    document.addEventListener('agentry-link', (e) => { e.preventDefault(); r((e as CustomEvent).detail); });
    document.querySelector('agentry-sources')!.shadowRoot!.querySelector<HTMLElement>('.title')!.click();
  }));
  expect(got).toEqual({ href: 'https://s1.example/page', host: 's1.example' });
});

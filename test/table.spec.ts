import { expect, mount, test } from './helpers.ts';

const CSV = 'name,age,note\nÉva,30,"a ""b"""\nbob,9,<b>x</b>\nAnn,,https://a.example\nCy,100,\u202e\n';
async function load(page: import('@playwright/test').Page, csv: string) {
  await mount(page, 'table', 'agentry-table');
  await page.evaluate(async (csv) => { (globalThis as any).picked = []; document.addEventListener('agentry-row-select', (e) => (globalThis as any).picked.push((e as CustomEvent).detail.row)); await document.querySelector('agentry-table')!.loadCsv(csv); }, csv);
  return page.locator('agentry-table');
}

test('shows, sorts and filters CSV as plain text', async ({ strict: page }) => {
  const el = await load(page, CSV);
  const names = () => el.locator('.rows .row').evaluateAll((r) => r.map((x) => x.firstElementChild!.textContent));
  expect(await names()).toEqual(['Éva', 'bob', 'Ann', 'Cy']);
  await expect(el.locator('.rows .cell').nth(2)).toHaveText('a "b"');
  await expect(el.locator('b, a')).toHaveCount(0);
  await expect(el.locator('.hidden')).toHaveText('right-to-left override');
  await el.getByRole('button', { name: 'age' }).click();
  expect(await names()).toEqual(['bob', 'Éva', 'Cy', 'Ann']);
  await expect(el.getByRole('columnheader', { name: 'age' })).toHaveAttribute('aria-sort', 'ascending');
  await el.getByRole('button', { name: 'age' }).click();
  expect(await names()).toEqual(['Cy', 'Éva', 'bob', 'Ann']);
  await el.getByRole('button', { name: 'age' }).click();
  expect(await names()).toEqual(['Éva', 'bob', 'Ann', 'Cy']);
  await el.getByRole('searchbox').fill('éV');
  expect(await names()).toEqual(['Éva']);
  await expect(el.getByRole('status').first()).toHaveText('1 of 4 rows');
});

test('100,000 rows keep few on the page and work by keyboard', async ({ strict: page }) => {
  const el = await load(page, 'id,v\n' + Array.from({ length: 100_000 }, (_, i) => `${i},x${i}`).join('\n'));
  const grid = el.getByRole('grid');
  await expect(grid).toHaveAttribute('aria-rowcount', '100001');
  expect(await el.locator('.rows .row').count()).toBeLessThan(40);
  await grid.focus();
  await page.keyboard.press('End');
  await expect(el.locator('.active .cell').first()).toHaveText('99999');
  await expect(el.locator('.active')).toBeInViewport();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.keyboard.press('PageUp');
  await page.keyboard.press('Home');
  await expect(el.locator('.active .cell').first()).toHaveText('0');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => (globalThis as any).picked)).toEqual([99998, 1]);
});

test('every row of a very long table can be reached', async ({ strict: page }) => {
  const el = await load(page, 'id\n' + Array.from({ length: 700_000 }, (_, i) => i).join('\n'));
  await el.getByRole('grid').focus();
  await page.keyboard.press('End');
  await expect(el.locator('.rows .row').last()).toHaveText('699999');
  for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowUp');
  await expect(el.locator('.active')).toHaveText('699959');
  await expect(el.locator('.active')).toBeInViewport();
});

test('columns from an agent can only pick known settings', async ({ strict: page }) => {
  const el = await load(page, CSV);
  await page.evaluate(() => { document.querySelector('agentry-table')!.columns = [{ label: '<b>Who</b>\u200b', align: 'active hidden' as never }, { align: 'center' }]; });
  await expect(el.getByRole('columnheader').first()).toHaveText('<b>Who</b>zero-width space');
  await expect(el.locator('.rows .cell').nth(0)).toHaveClass('cell start');
  await expect(el.locator('.rows .cell').nth(1)).toHaveClass('cell center');
  await page.evaluate(() => { const t = document.querySelector('agentry-table')!; t.clear(); t.clear(); return t.loadCsv('a\n1\n'); });
  await expect(el.locator('.rows .cell')).toHaveText('1');
});

test('bad, empty and oversized files give a message', async ({ strict: page }) => {
  const el = await load(page, 'a,b\n"1,2\n');
  await expect(el.locator('.message')).toHaveText('This is not valid CSV.');
  await page.evaluate(() => document.querySelector('agentry-table')!.loadCsv('a,b\n'));
  await expect(el.getByRole('status').first()).toHaveText('0 rows');
  await page.evaluate(() => document.querySelector('agentry-table')!.loadCsv(new Uint8Array(64 * 1024 * 1024 + 1)));
  await expect(el.locator('.message')).toContainText('larger than 64 MB');
  await page.evaluate(() => { document.querySelector('agentry-table')!.src = '/test/missing.csv'; });
  await expect(el.locator('.message')).toHaveText('The data could not be downloaded.');
});

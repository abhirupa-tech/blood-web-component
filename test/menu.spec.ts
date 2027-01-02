import { expect, test } from './helpers.ts';
import type { Page } from '@playwright/test';

const make = (page: Page, tag: string, props: object) => page.evaluate(async ([tag, props]) => {
  await import('/dist/index.js' as string);
  const el = Object.assign(document.createElement(tag), props);
  const heard: unknown[] = ((globalThis as any).heard = []);
  for (const name of ['agentry-pick', 'agentry-send']) el.addEventListener(name, (e) => { const d = (e as CustomEvent).detail; heard.push([name, { ...d, ...(d.files && { files: d.files.length }) }]); });
  const room = document.createElement('div');
  room.style.paddingTop = '300px';
  room.append(el);
  document.body.append(room);
}, [tag, props] as const);
const heard = (page: Page) => page.evaluate(() => (globalThis as any).heard);
const ITEMS = [{ id: 'a', label: 'Apple' }, { id: 'b', label: 'Banana', checked: false }, { id: 'c', label: 'Cherry', disabled: true }];

test.describe('menu', () => {
  test('works by keyboard, and tells the app what was picked', async ({ strict: page }) => {
    await make(page, 'agentry-menu', { items: ITEMS });
    const plus = page.getByRole('button', { name: 'Add' }), menu = page.getByRole('menu');
    await plus.focus();
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Apple' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByRole('menuitem', { name: 'Cherry' })).toBeFocused();
    await page.keyboard.press('Enter'); // it is disabled
    await expect(menu).toBeVisible();
    await page.keyboard.press('b');
    await expect(page.getByRole('menuitemcheckbox', { name: 'Banana' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden();
    await expect(plus).toBeFocused();
    expect(await heard(page)).toEqual([['agentry-pick', { id: 'b', checked: true }]]);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitemcheckbox', { name: 'Banana' })).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(plus).toBeFocused();
  });

  test('opens when a mouse rests on it, stays on the first click, and closes outside', async ({ strict: page }) => {
    await make(page, 'agentry-menu', { items: ITEMS });
    const plus = page.getByRole('button', { name: 'Add' }), menu = page.getByRole('menu');
    await plus.hover();
    await expect(menu).toBeVisible();
    await page.mouse.move(600, 20);
    await expect(menu).toBeHidden();
    await plus.hover();
    await expect(menu).toBeVisible();
    await plus.click();
    await page.mouse.move(600, 20);
    await page.waitForTimeout(450);
    await expect(menu).toBeVisible();
    await page.mouse.click(600, 20);
    await expect(menu).toBeHidden();
  });

  test('labels are text, and without items nothing shows', async ({ strict: page }) => {
    await make(page, 'agentry-menu', { items: [{ id: 'x', label: '<img src=x>', icon: 'constructor' }], open: true });
    await expect(page.getByRole('menuitem')).toHaveText('<img src=x>');
    await page.evaluate(() => { document.querySelector('agentry-menu')!.items = []; });
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(page.locator('agentry-menu')).toBeHidden();
  });
});

const PROPS = { menu: ['files', 'commands', { id: 'copy', label: 'Email me a copy', checked: false }], commands: [{ name: 'refund', text: 'Refund an order' }, { name: 'return' }, { name: 'track' }] };

for (const tag of ['agentry-composer', 'agentry-chat']) test.describe(`${tag} menu`, () => {
  test('shows the lines the app chose, and none without them', async ({ strict: page }) => {
    await make(page, tag, { ...PROPS, style: 'height: 200px' });
    const plus = page.getByRole('button', { name: 'Add', exact: true });
    await plus.click();
    await expect(page.getByRole('menu').first()).toHaveText(/Add files or photos.*Slash commands.*Email me a copy/);
    const chosen = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: 'Add files or photos' }).click();
    await (await chosen).setFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') });
    await expect(page.getByRole('list', { name: 'Attached files' })).toContainText('a.txt');
    await plus.click();
    await page.getByRole('menuitemcheckbox', { name: 'Email me a copy' }).click();
    expect(await heard(page)).toEqual([['agentry-pick', { id: 'copy', checked: true }]]);
    await page.evaluate((tag) => { (document.querySelector(tag) as any).menu = []; }, tag);
    await expect(plus).toBeHidden();
  });

  test('the built-in lines keep working under the app’s own words', async ({ strict: page }) => {
    await make(page, tag, { menu: [{ id: 'files', label: 'Upload a receipt' }, { id: 'commands', label: 'Shortcuts' }], style: 'height: 200px' });
    const plus = page.getByRole('button', { name: 'Add', exact: true });
    await plus.click();
    await expect(page.getByRole('menuitem')).toHaveText(['Upload a receipt']); // no commands yet
    const chosen = page.waitForEvent('filechooser');
    await page.getByRole('menuitem').click();
    await chosen;
    expect(await page.evaluate((tag) => (document.querySelector(tag) as any).attach, tag)).toBe(true); // paste and drop too
    await page.evaluate((tag) => { (document.querySelector(tag) as any).commands = [{ name: 'refund' }]; }, tag);
    await plus.click();
    await page.getByRole('menuitem', { name: 'Shortcuts' }).click();
    await expect(page.getByRole('menuitem', { name: '/refund' })).toBeVisible();
    expect(await heard(page)).toEqual([]);
  });

  test('a slash lists the commands, and the app learns which one was sent', async ({ strict: page }) => {
    await make(page, tag, PROPS);
    const box = page.getByRole('textbox');
    await box.focus();
    await page.keyboard.type('/re');
    await expect(page.getByRole('menuitem')).toHaveText([/refund/, /return/]);
    await expect(page.getByText('/refund, Refund an order, 1 of 2', { exact: true })).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await expect(page.getByText('/return, 2 of 2', { exact: true })).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(box).toHaveValue('/refund ');
    await expect(box).toBeFocused();
    await page.keyboard.type('1042');
    await page.keyboard.press('Enter');
    expect(await heard(page)).toEqual([['agentry-send', { text: '/refund 1042', files: 0, command: 'refund' }]]);
    // Anything else after a slash is ordinary text.
    await page.keyboard.type('/etc');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.keyboard.press('Enter');
    expect((await heard(page))[1]).toEqual(['agentry-send', { text: '/etc', files: 0 }]);
  });

  test('the menu line for commands opens the same list, and Escape keeps the text', async ({ strict: page }) => {
    await make(page, tag, PROPS);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Slash commands' }).click();
    await expect(page.getByRole('menuitem')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    await expect(page.getByRole('textbox')).toHaveValue('/');
    await expect(page.getByRole('textbox')).toBeFocused();
  });
});

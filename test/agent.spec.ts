import { expect, mount, test } from './helpers.ts';

test('reasoning starts closed and formats only when opened', async ({ strict: page }) => {
  const modules: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('.wasm')) modules.push(r.url()); });
  await mount(page, 'reasoning', 'blood-reasoning');
  await page.evaluate(() => { const el = document.querySelector('blood-reasoning')!; el.append('First **step'); });
  const el = page.locator('blood-reasoning');
  await expect(el.locator('summary')).toHaveText('Thinking…');
  expect(modules).toEqual([]);
  await el.locator('summary').click();
  await page.evaluate(() => { const el = document.querySelector('blood-reasoning')!; el.append('** done'); el.finish(); });
  await expect(el.locator('strong')).toHaveText('step');
  await expect(el.locator('summary')).toHaveText('Reasoning');
});

test('a tool call streams its inputs as text, then shows a tree', async ({ strict: page }) => {
  await mount(page, 'tool-call', 'blood-tool-call', { name: 'send\u202email' });
  const el = page.locator('blood-tool-call');
  await expect(el.locator('.name')).toHaveText('sendright-to-left overridemail');
  await page.evaluate(() => document.querySelector('blood-tool-call')!.appendArgs('{"to": "a@b.co", "body": "<b>'));
  await expect(el.locator('pre')).toHaveText('{"to": "a@b.co", "body": "<b>');
  await page.evaluate(() => document.querySelector('blood-tool-call')!.appendArgs('hi"}'));
  await expect(el.locator('blood-json .leaf')).toHaveText(['"to": "a@b.co"', '"body": "<b>hi"']);
  await expect(el.getByRole('status')).toHaveText('Running');
  await page.evaluate(() => Object.assign(document.querySelector('blood-tool-call')!, { status: 'failed', result: 'No <i>access</i>' }));
  await expect(el.getByRole('status')).toHaveText('Failed');
  await expect(el.locator('[part=result] pre')).toHaveText('No <i>access</i>');
});

test('the app chooses how a result is shown', async ({ strict: page }) => {
  await mount(page, 'tool-call', 'blood-tool-call', { result: { markdown: '**ok** ![x](https://evil.example/x.png)' } });
  const el = page.locator('blood-tool-call');
  await expect(el.locator('strong')).toHaveText('ok');
  await page.evaluate(() => { document.querySelector('blood-tool-call')!.result = { oldText: 'a', newText: 'b' }; });
  await expect(el.locator('blood-diff .summary')).toHaveText('1 added, 1 removed');
  await page.evaluate(() => { document.querySelector('blood-tool-call')!.result = { json: { a: 1 } }; });
  await expect(el.locator('blood-json .leaf')).toHaveText('"a": 1');
});

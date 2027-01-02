import { expect, mount, test } from './helpers.ts';

test('reasoning starts closed and formats only when opened', async ({ strict: page }) => {
  const modules: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('.wasm')) modules.push(r.url()); });
  await mount(page, 'reasoning', 'agentry-reasoning');
  await page.evaluate(() => { const el = document.querySelector('agentry-reasoning')!; el.append('First **step'); });
  const el = page.locator('agentry-reasoning');
  await expect(el.locator('summary')).toHaveText('Thinking…');
  expect(modules).toEqual([]);
  await el.locator('summary').click();
  await page.evaluate(() => { const el = document.querySelector('agentry-reasoning')!; el.append('** done'); el.finish(); });
  await expect(el.locator('strong')).toHaveText('step');
  await expect(el.locator('summary')).toHaveText(/^Thought for \d+ s$/);
  for (const [duration, label] of [[0.2, 'Thought for 1 s'], [12, 'Thought for 12 s'], [60, 'Thought for 1 min'], [95, 'Thought for 1 min 35 s'], [-1, 'Reasoning'], [null, 'Reasoning']]) {
    await page.evaluate((d) => { document.querySelector('agentry-reasoning')!.duration = d as number | null; }, duration);
    await expect(el.locator('summary')).toHaveText(label as string);
  }
});

test('the details of a tool call can be closed and opened again', async ({ strict: page }) => {
  await mount(page, 'tool-call', 'agentry-tool-call', { name: 'search' });
  const el = page.locator('agentry-tool-call'), details = el.getByRole('button', { name: 'Details' });
  await expect(details).toHaveCount(0); // nothing to show yet
  await page.evaluate(() => { document.querySelector('agentry-tool-call')!.result = 'Found 2'; });
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  await details.press('Enter');
  await expect(el.locator('pre')).toBeHidden();
  await page.evaluate(() => { document.querySelector('agentry-tool-call')!.args = { a: 1 }; }); // news doesn't reopen it
  await expect(el.locator('agentry-json')).toHaveCount(1); // the tree loads after the plain text
  await expect(el.locator('agentry-json')).toBeHidden();
  await details.click();
  await expect(el.locator('pre')).toHaveText('Found 2');
});

test('a tool call streams its inputs as text, then shows a tree', async ({ strict: page }) => {
  await mount(page, 'tool-call', 'agentry-tool-call', { name: 'send\u202email' });
  const el = page.locator('agentry-tool-call');
  await expect(el.locator('.name')).toHaveText('sendright-to-left overridemail');
  await page.evaluate(() => document.querySelector('agentry-tool-call')!.appendArgs('{"to": "a@b.co", "body": "<b>'));
  await expect(el.locator('pre')).toHaveText('{"to": "a@b.co", "body": "<b>');
  await page.evaluate(() => document.querySelector('agentry-tool-call')!.appendArgs('hi"}'));
  await expect(el.locator('agentry-json .leaf')).toHaveText(['"to": "a@b.co"', '"body": "<b>hi"']);
  await expect(el.getByRole('status')).toHaveText('Running');
  await page.evaluate(() => Object.assign(document.querySelector('agentry-tool-call')!, { status: 'failed', result: 'No <i>access</i>' }));
  await expect(el.getByRole('status')).toHaveText('Failed');
  await expect(el.locator('[part=result] pre')).toHaveText('No <i>access</i>');
});

test('the app chooses how a result is shown', async ({ strict: page }) => {
  await mount(page, 'tool-call', 'agentry-tool-call', { result: { markdown: '**ok** ![x](https://evil.example/x.png)' } });
  const el = page.locator('agentry-tool-call');
  await expect(el.locator('strong')).toHaveText('ok');
  await page.evaluate(() => { document.querySelector('agentry-tool-call')!.result = { oldText: 'a', newText: 'b' }; });
  await expect(el.locator('agentry-diff .summary')).toHaveText('1 added, 1 removed');
  await page.evaluate(() => { document.querySelector('agentry-tool-call')!.result = { json: { a: 1 } }; });
  await expect(el.locator('agentry-json .leaf')).toHaveText('"a": 1');
});

import type { Page } from '@playwright/test';
import { expect, mount, test } from './helpers.ts';

const approval = { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] };
const editable = { ...approval, properties: { ...approval.properties, editedArgs: { type: 'object' } } };
const email = { id: 't1', name: 'send_email', args: '{"to":"a@b.co","body":"hi"}' };

async function show(page: Page, requests: unknown[], toolCalls: unknown[] = []) {
  await page.evaluate(() => { (globalThis as any).sent = []; document.addEventListener('agentry-response', (e) => (globalThis as any).sent.push((e as CustomEvent).detail)); });
  await mount(page, 'request', 'agentry-request', { toolCalls, requests });
  await page.waitForTimeout(550); // past the guard against stray clicks
  return page.locator('agentry-request');
}
const sent = (page: Page) => page.evaluate(() => (globalThis as any).sent);

test('approving fires one response in AG-UI format', async ({ strict: page }) => {
  const el = await show(page, [{ id: 'i1', reason: 'tool_call', toolCallId: 't1', message: 'Totally safe <b>!</b>', responseSchema: approval }], [email]);
  await expect(el.locator('h2')).toHaveText('The agent wants to run send_email');
  await expect(el.locator('.inputs > div')).toHaveText(['to"a@b.co"', 'body"hi"']);
  await expect(el.locator('h3').last()).toHaveText('What the agent says about it (not verified)');
  await expect(el.locator('blockquote')).toHaveText('Totally safe <b>!</b>');
  await el.getByRole('button', { name: 'Approve' }).dblclick();
  await page.evaluate(() => { const e = document.querySelector('agentry-request')!; e.requests = structuredClone(e.requests) as any; e.toolCalls = []; e.respond('i1', { approved: true }); });
  expect(await sent(page)).toEqual([{ resume: [{ interruptId: 'i1', status: 'resolved', payload: { approved: true } }] }]);
  await expect(el.getByRole('status')).toHaveText('Answer sent.');
});

test('nothing is approved by Enter, by a stray early click, or by default', async ({ strict: page }) => {
  await page.evaluate(() => { (globalThis as any).sent = []; document.addEventListener('agentry-response', (e) => (globalThis as any).sent.push((e as CustomEvent).detail)); });
  await mount(page, 'request', 'agentry-request', { toolCalls: [email], requests: [{ id: 'i1', reason: 'tool_call', toolCallId: 't1' }] });
  await page.evaluate(() => (document.querySelector('agentry-request')!.shadowRoot!.querySelectorAll('button')[1] as HTMLElement).click());
  expect(await page.evaluate(() => document.querySelector('agentry-request')!.shadowRoot!.activeElement)).toBeNull();
  await page.waitForTimeout(550);
  const approve = page.locator('agentry-request').getByRole('button', { name: 'Approve' });
  await approve.focus();
  await page.keyboard.press('Enter');
  expect(await sent(page)).toEqual([]);
  await page.keyboard.press('Space');
  expect(await sent(page)).toHaveLength(1);
});

test('a tool call without its inputs can only be denied', async ({ strict: page }) => {
  const el = await show(page, [{ id: 'i1', reason: 'tool_call', toolCallId: 'other', responseSchema: approval }], [email]);
  await expect(el.getByRole('button', { name: 'Approve' })).toBeDisabled();
  await el.getByRole('button', { name: 'Deny' }).click();
  expect(await sent(page)).toEqual([{ resume: [{ interruptId: 'i1', status: 'resolved', payload: { approved: false } }] }]);
});

test('hidden characters in names, inputs and claims are labelled', async ({ strict: page }) => {
  const el = await show(page, [{ id: 'i1', reason: 'tool_call', toolCallId: 't1', message: 'ok\u200b' }], [{ id: 't1', name: 'rm\u202e', args: '{"path":"/\u2066home"}' }]);
  await expect(el.locator('.hidden')).toHaveText(['right-to-left override', 'left-to-right isolate', 'zero-width space']);
});

test('input rows keep repeated, odd and nested values exactly as sent', async ({ strict: page }) => {
  const args = '{"a":1.0,"a":"1","":null," b ":[],"c":{"d":[1e3]},"x\\": 1":"<b>"}';
  const el = await show(page, [{ id: 'i1', reason: 'tool_call', toolCallId: 't1' }], [{ ...email, args }]);
  await expect(el.locator('dt')).toHaveText(['a', 'a', '""', '" b "', 'c', 'x\\": 1'], { useInnerText: false });
  expect(await el.locator('dd').allTextContents()).toEqual(['1.0', '"1"', 'null', '[]', '{\n  "d": [\n    1e3\n  ]\n}', '"<b>"']);
  for (const other of ['[1,2]', '{}', '"text"', '{"a":']) {
    await page.evaluate((args) => { document.querySelector('agentry-request')!.toolCalls = [{ id: 't1', name: 'x', args }]; }, other);
    await expect(el.locator('pre.inputs')).toHaveText(other === '[1,2]' ? '[\n  1,\n  2\n]' : other);
  }
});

test('edits show as a diff and are sent in full', async ({ strict: page }) => {
  const el = await show(page, [{ id: 'i1', reason: 'tool_call', toolCallId: 't1', responseSchema: editable }], [email]);
  await el.getByRole('button', { name: 'Edit inputs' }).click();
  const area = el.getByLabel('Edited inputs, as JSON');
  await area.fill('{"to": "a@b.co"');
  await el.getByRole('button', { name: 'Approve' }).click();
  await expect(el.getByRole('alert')).toHaveText('Your edited inputs are not valid JSON.');
  await area.fill('{\n  "to": "a@b.co",\n  "body": "hello"\n}');
  await expect(el.locator('agentry-diff .summary')).toHaveText('1 added, 1 removed');
  await el.getByRole('button', { name: 'Approve' }).click();
  expect(await sent(page)).toEqual([{ resume: [{ interruptId: 'i1', status: 'resolved', payload: { approved: true, editedArgs: { to: 'a@b.co', body: 'hello' } } }] }]);
});

test('editing is offered only when the schema allows it and values survive it', async ({ strict: page }) => {
  let el = await show(page, [{ id: 'i1', reason: 'tool_call', toolCallId: 't1', responseSchema: approval }], [email]);
  await expect(el.getByRole('button', { name: 'Edit inputs' })).toHaveCount(0);
  el = await show(page, [{ id: 'i2', reason: 'tool_call', toolCallId: 't1', responseSchema: editable }], [{ ...email, args: '{"id":12345678901234567890}' }]);
  await expect(el.locator('dd')).toHaveText('12345678901234567890');
  await expect(el.getByRole('button', { name: 'Edit inputs' })).toHaveCount(0);
  await expect(el.locator('.hint')).toContainText('too precise');
});

test('several requests are answered together', async ({ strict: page }) => {
  const el = await show(page, [{ id: 'a', reason: 'tool_call', toolCallId: 't1' }, { id: 'b', reason: 'confirmation', responseSchema: { type: 'boolean' } }, { id: 'c', reason: 'acme:form' }], [email]);
  const send = el.getByRole('button', { name: 'Send all answers' });
  await el.getByRole('button', { name: 'Approve' }).first().click();
  await el.getByRole('button', { name: 'Deny' }).nth(1).click();
  await expect(send).toBeDisabled();
  await el.getByRole('button', { name: 'Cancel' }).click();
  expect(await sent(page)).toEqual([]);
  await send.click();
  expect(await sent(page)).toEqual([{ resume: [{ interruptId: 'a', status: 'resolved', payload: { approved: true } }, { interruptId: 'b', status: 'resolved', payload: false }, { interruptId: 'c', status: 'cancelled' }] }]);
});

test('questions check their fields, and changing an answer withdraws it', async ({ strict: page }) => {
  const form = { type: 'object', required: ['name', 'size', 'gift'], properties: { name: { type: 'string', title: 'Your name', maxLength: 5 }, size: { enum: ['S', 'M'] }, count: { type: 'integer', minimum: 1 }, gift: { type: 'boolean', default: true } } };
  const el = await show(page, [{ id: 'q', reason: 'input_required', message: 'Order?', responseSchema: form }, { id: 'r', reason: 'input_required', responseSchema: { type: 'string' } }]);
  expect(await el.locator('input:checked').count()).toBe(0);
  await el.getByRole('button', { name: 'Send answer' }).first().click();
  await expect(el.locator('fieldset .error').filter({ hasText: /./ })).toHaveText(['This is needed.', 'Choose one.', 'Choose one.']);
  await el.getByLabel('Your name').fill('Abcdef');
  await el.getByLabel('M', { exact: true }).check();
  await el.getByLabel('No', { exact: true }).check();
  await el.getByLabel('count (optional)').fill('0');
  await el.getByRole('button', { name: 'Send answer' }).first().click();
  await expect(el.locator('fieldset .error').filter({ hasText: /./ })).toHaveText(['Enter at most 5 characters.', 'Enter 1 or more.']);
  await el.getByLabel('Your name').fill('Ab');
  await el.getByLabel('count (optional)').fill('2');
  await el.getByRole('button', { name: 'Send answer' }).first().click();
  await el.getByLabel('Your answer').fill('x');
  await el.getByRole('button', { name: 'Send answer' }).nth(1).click();
  const send = el.getByRole('button', { name: 'Send all answers' });
  await expect(send).toBeEnabled();
  await el.getByLabel('Your answer').fill('xy');
  await expect(send).toBeDisabled();
  await el.getByRole('button', { name: 'Send answer' }).nth(1).click();
  await send.click();
  expect(await sent(page)).toEqual([{ resume: [{ interruptId: 'q', status: 'resolved', payload: { name: 'Ab', size: 'M', count: 2, gift: false } }, { interruptId: 'r', status: 'resolved', payload: 'xy' }] }]);
});

test('expired requests lock, also while open', async ({ strict: page }) => {
  let el = await show(page, [{ id: 'i1', reason: 'confirmation', expiresAt: '2020-01-01T00:00:00Z' }]);
  await expect(el.getByRole('button', { name: 'Approve' })).toBeDisabled();
  await expect(el.getByRole('status')).toHaveText('This request has expired and can no longer be answered.');
  el = await show(page, [{ id: 'i2', reason: 'confirmation', expiresAt: new Date(Date.now() + 1200).toISOString() }]);
  await expect(el.getByRole('button', { name: 'Approve' })).toBeEnabled();
  await expect(el.getByRole('button', { name: 'Approve' })).toBeDisabled();
  await page.evaluate(() => document.querySelector('agentry-request')!.respond('i2', true));
  expect(await sent(page)).toEqual([]);
});

test('unsupported forms are left to the app', async ({ strict: page }) => {
  const el = await show(page, [{ id: 'i1', reason: 'input_required', responseSchema: { type: 'object', properties: { tags: { type: 'array' } } } }]);
  await expect(el.getByText('This question needs a form')).toBeVisible();
  await page.evaluate(() => document.querySelector('agentry-request')!.respond('i1', { tags: ['a'] }));
  expect(await sent(page)).toEqual([{ resume: [{ interruptId: 'i1', status: 'resolved', payload: { tags: ['a'] } }] }]);
});

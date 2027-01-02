import type { Page } from '@playwright/test';
import { expect, mount, test } from './helpers.ts';

const set = (page: Page, tag: string, props: object) => page.evaluate(([tag, p]) => { Object.assign(document.querySelector(tag as string)!, p); }, [tag, props] as const);

test.describe('plan', () => {
  const steps = [{ label: 'Find the order', status: 'done', note: 'Order 1042' }, { label: 'Ask for approval', status: 'running' }, { label: 'Send the refund' }];

  test('lists the steps in order, each with its state in words', async ({ strict: page }) => {
    await mount(page, 'plan', 'agentry-plan', { steps });
    await expect(page.getByRole('list', { name: 'Plan' })).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveText([/Find the order.*Done.*Order 1042/, /Ask for approval.*In progress/, /Send the refund.*Waiting/]);
    await expect(page.locator('[aria-current=step]')).toHaveText(/Ask for approval/);
    await expect(page.getByRole('status')).toHaveText(''); // a plan that was already there is not news
  });

  test('announces steps that finish or fail, and nothing when the same steps are set again', async ({ strict: page }) => {
    await mount(page, 'plan', 'agentry-plan', { steps });
    await set(page, 'agentry-plan', { steps: [steps[0], { ...steps[1], status: 'done' }, { label: 'Send the refund', status: 'running' }] });
    await expect(page.getByRole('status')).toHaveText('Ask for approval: Done');
    await set(page, 'agentry-plan', { steps: [steps[0], { ...steps[1], status: 'done' }, { label: 'Send the refund', status: 'failed' }] });
    await expect(page.getByRole('status')).toHaveText('Send the refund: Failed');
  });

  test('treats labels as text and unknown states as waiting, and hides when empty', async ({ strict: page }) => {
    await mount(page, 'plan', 'agentry-plan', { steps: [{ label: '<img src=x onerror=alert(1)>\u202e', status: 'constructor' }] });
    await expect(page.getByRole('listitem')).toHaveText(/<img src=x onerror=alert\(1\)>.*Waiting/);
    await expect(page.locator('img')).toHaveCount(0);
    await set(page, 'agentry-plan', { steps: [] });
    await expect(page.locator('agentry-plan')).toBeHidden();
  });
});

test.describe('suggestions', () => {
  test('each prompt is a button that tells the app its text', async ({ strict: page }) => {
    await mount(page, 'suggestions', 'agentry-suggestions', { suggestions: ['Where is my order?', '<b>x</b>'] });
    await page.evaluate(() => { const w = globalThis as any; w.picked = []; document.addEventListener('agentry-suggest', (e) => w.picked.push((e as CustomEvent).detail)); });
    await expect(page.getByRole('list', { name: 'Suggestions' }).getByRole('button')).toHaveText(['Where is my order?', '<b>x</b>']);
    await page.getByRole('button', { name: 'Where is my order?' }).click();
    expect(await page.evaluate(() => (globalThis as any).picked)).toEqual([{ text: 'Where is my order?' }]);
    await set(page, 'agentry-suggestions', { suggestions: [] });
    await expect(page.locator('agentry-suggestions')).toBeHidden();
  });
});

test.describe('chat', () => {
  const start = async (page: Page, props: Record<string, unknown> = {}) => {
    await mount(page, 'chat', 'agentry-chat', props);
    await page.evaluate(() => {
      const w = globalThis as any, chat = document.querySelector('agentry-chat')!;
      chat.style.height = '500px';
      w.heard = [];
      for (const type of ['agentry-send', 'agentry-stop', 'agentry-response']) chat.addEventListener(type, (e) => { w.heard.push([type, (e as CustomEvent).detail]); if (w.refuse) e.preventDefault(); });
    });
  };
  const handle = (page: Page, ...events: object[]) => page.evaluate((events) => { for (const e of events) document.querySelector('agentry-chat')!.handle(e as any); }, events);
  const heard = (page: Page) => page.evaluate(() => (globalThis as any).heard);
  const messages = (page: Page) => page.locator('agentry-message');
  const box = (page: Page) => page.getByRole('textbox', { name: 'Message' });
  const text = (id: string, delta: string) => [{ type: 'TEXT_MESSAGE_START', messageId: id, role: 'assistant' }, { type: 'TEXT_MESSAGE_CONTENT', messageId: id, delta }, { type: 'TEXT_MESSAGE_END', messageId: id }];
  const run = { type: 'RUN_STARTED', threadId: 't', runId: 'r' }, done = { type: 'RUN_FINISHED', threadId: 't', runId: 'r' };

  test('shows what the person sends, tells the app once, and streams the answer below it', async ({ strict: page }) => {
    await start(page);
    await box(page).fill('Refund order 1042');
    await box(page).press('Enter');
    expect(await heard(page)).toEqual([['agentry-send', { text: 'Refund order 1042', files: [] }]]);
    await expect(messages(page)).toHaveText([/^Refund order 1042/]);
    await handle(page, run);
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expect(page.locator('agentry-message .dots').last()).toBeVisible();
    await handle(page, ...text('m1', 'It **can** be refunded.'), done);
    await expect(page.locator('agentry-message agentry-markdown strong')).toHaveText('can');
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
    await expect(messages(page)).toHaveCount(2);
  });

  test('the message is in place before the app answers, and a refused one is taken back', async ({ strict: page }) => {
    await start(page);
    await page.evaluate(() => { const chat = document.querySelector('agentry-chat')!; chat.addEventListener('agentry-send', () => { if (!(globalThis as any).refuse) chat.add('agent', 'At once.'); }); });
    await box(page).fill('one');
    await box(page).press('Enter');
    await expect(messages(page)).toHaveText([/^one/, /At once/]);
    await page.evaluate(() => { (globalThis as any).refuse = true; });
    await box(page).fill('two');
    await box(page).press('Enter');
    await expect(messages(page)).toHaveCount(2);
    await expect(box(page)).toHaveValue('two');
  });

  test('one answer holds reasoning, a tool call, an approval and the text that follows', async ({ strict: page }) => {
    await start(page);
    await handle(page, run,
      { type: 'REASONING_MESSAGE_START', messageId: 'r1' }, { type: 'REASONING_MESSAGE_CONTENT', messageId: 'r1', delta: 'Checking.' }, { type: 'REASONING_MESSAGE_END', messageId: 'r1' },
      { type: 'TOOL_CALL_START', toolCallId: 'c1', toolCallName: 'refund' }, { type: 'TOOL_CALL_ARGS', toolCallId: 'c1', delta: '{"amount":40}' }, { type: 'TOOL_CALL_END', toolCallId: 'c1' },
      { ...done, outcome: { type: 'interrupt', interrupts: [{ id: 'i1', reason: 'tool_call', toolCallId: 'c1', message: 'Refund it?', responseSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] } }] } });
    await expect(page.locator('agentry-tool-call [part=status]')).toHaveText('Waiting for you');
    await expect(page.locator('agentry-request')).toContainText('40');
    await page.waitForTimeout(550); // buttons ignore clicks that come too soon
    await page.getByRole('button', { name: /approve/i }).click();
    expect(await heard(page)).toEqual([['agentry-response', { resume: [{ interruptId: 'i1', status: 'resolved', payload: { approved: true } }] }]]);
    await handle(page, run, { type: 'TOOL_CALL_RESULT', toolCallId: 'c1', messageId: 'x', content: 'Sent' }, ...text('m1', 'Done.'), done);
    await expect(page.locator('agentry-tool-call [part=status]')).toHaveText('Done');
    await expect(messages(page)).toHaveCount(1);
  });

  test('a suggestion fills the box for the person to check, and sends nothing', async ({ strict: page }) => {
    await start(page, { suggestions: ['Where is my order?'] });
    await page.getByRole('button', { name: 'Where is my order?' }).click();
    await expect(box(page)).toHaveValue('Where is my order?');
    await expect(box(page)).toBeFocused();
    expect(await heard(page)).toEqual([]);
    await handle(page, run);
    await expect(page.locator('agentry-suggestions')).toBeHidden(); // nothing to suggest while the agent works
    await handle(page, done);
    await expect(page.locator('agentry-suggestions')).toBeVisible();
  });

  test('the app’s own component shows a tool it names, with plain data', async ({ strict: page }) => {
    await start(page);
    await page.evaluate(() => {
      customElements.define('weather-card', class extends HTMLElement { set args(v: any) { this.textContent = `${typeof v} ${v?.city ?? ''}`; } });
      document.querySelector('agentry-chat')!.tools = { get_weather: 'weather-card' };
    });
    const call = (id: string, name: string, args: string, result: string) => [{ type: 'TOOL_CALL_START', toolCallId: id, toolCallName: name }, { type: 'TOOL_CALL_ARGS', toolCallId: id, delta: args }, { type: 'TOOL_CALL_END', toolCallId: id }, { type: 'TOOL_CALL_RESULT', toolCallId: id, messageId: id, content: result }];
    await handle(page, run, ...call('a', 'get_weather', '{"city":"Oslo"}', '12°C'), ...call('b', 'constructor', '{}', 'x'), done);
    await expect(page.locator('weather-card')).toHaveText('object Oslo');
    expect(await page.locator('weather-card').evaluate((el: any) => [el.name, el.status, el.result])).toEqual(['get_weather', 'done', '12°C']);
    await expect(page.locator('agentry-tool-call')).toHaveCount(1); // other names, even odd ones, keep the standard view
  });

  test('a failed run says so, and Stop, saved messages and clear work', async ({ strict: page }) => {
    await start(page);
    await page.evaluate(() => { const c = document.querySelector('agentry-chat')!; c.add('user', 'Hi <b>'); c.add('agent', 'Hello **you**'); });
    await expect(messages(page).first()).toHaveText(/^Hi <b>/);
    await expect(page.locator('agentry-message strong')).toHaveText('you');
    await handle(page, run);
    await page.getByRole('button', { name: 'Stop' }).click();
    expect(await heard(page)).toEqual([['agentry-stop', null]]);
    await handle(page, { type: 'RUN_ERROR', message: 'secret stack trace' });
    await expect(page.getByRole('alert')).toHaveText('The agent couldn’t finish. You can send your message again.');
    await expect(page.locator('agentry-chat')).not.toContainText('secret');
    await expect(page.getByRole('button', { name: 'Stop' })).toBeHidden();
    await page.evaluate(() => document.querySelector('agentry-chat')!.clear());
    await expect(messages(page)).toHaveCount(0);
  });

  test('system messages are left out, and the chat fills the height it is given', async ({ strict: page }) => {
    await start(page);
    await handle(page, { type: 'TEXT_MESSAGE_CHUNK', messageId: 's', role: 'system', delta: 'You are a shop agent' }, { type: 'TEXT_MESSAGE_CHUNK', messageId: 'u', role: 'user', delta: 'Hi' }, done);
    await expect(messages(page)).toHaveText([/^Hi/]);
    const bottom = await page.locator('agentry-composer').evaluate((el) => el.getBoundingClientRect().bottom - (el.getRootNode() as ShadowRoot).host.getBoundingClientRect().bottom);
    expect(Math.abs(bottom)).toBeLessThan(2);
  });
});

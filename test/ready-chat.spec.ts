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

  test('an app can change their colours and corners, and hovering keeps the background', async ({ strict: page }) => {
    await mount(page, 'suggestions', 'agentry-suggestions', { suggestions: ['Yes'] });
    await page.evaluate(() => { for (const [k, v] of Object.entries({ background: 'rgb(0, 0, 200)', text: 'rgb(255, 255, 255)', border: 'rgb(1, 2, 3)', radius: '3px' })) document.querySelector('agentry-suggestions')!.style.setProperty(`--agentry-suggestion-${k}`, v); });
    const button = page.getByRole('button');
    await expect(button).toHaveCSS('background-color', 'rgb(0, 0, 200)');
    await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(button).toHaveCSS('border-top-color', 'rgb(1, 2, 3)');
    await expect(button).toHaveCSS('border-top-left-radius', '3px');
    await button.hover();
    await page.waitForTimeout(250); // the colour fades in
    const [red, , blue] = await button.evaluate((el) => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; });
    expect(red).toBeGreaterThan(0);
    expect(red).toBeLessThan(40);
    expect(blue).toBeGreaterThan(190);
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
    await expect(page.locator('[part=suggestions]')).toBeHidden(); // nothing to suggest while the agent works
    await handle(page, done);
    await expect(page.locator('[part=suggestions]')).toBeVisible();
  });

  const replies = (page: Page) => page.getByRole('list', { name: 'Suggested replies' }).getByRole('button');

  test('a reply is sent with one tap, and leaves a draft alone', async ({ strict: page }) => {
    await start(page, { suggestions: ['Where is my order?'] });
    await handle(page, run, ...text('m1', 'Shall I refund it?'));
    await set(page, 'agentry-chat', { replies: ['Yes', ' ', 'Wait', '<b>x</b>', 'four', 'five'] });
    await expect(replies(page)).toHaveCount(0); // not while the agent works
    await handle(page, done);
    await expect(replies(page)).toHaveText(['Yes', 'Wait', '<b>x</b>', 'four']);
    await expect(page.locator('[part=suggestions]')).toBeHidden(); // those fill the box instead, so the two never mix
    expect(await page.evaluate(() => { const c = document.querySelector('agentry-chat')!.shadowRoot!; return c.querySelector('[part=replies]')!.getBoundingClientRect().top >= c.querySelector('agentry-message')!.getBoundingClientRect().bottom; })).toBe(true);
    await box(page).fill('a draft');
    await page.evaluate(() => { const w = globalThis as any; w.picked = 0; document.addEventListener('agentry-suggest', () => w.picked++); });
    await replies(page).first().click();
    expect(await heard(page)).toEqual([['agentry-send', { text: 'Yes', files: [] }]]);
    expect(await page.evaluate(() => (globalThis as any).picked)).toBe(0); // the app hears one event, not two
    await expect(messages(page)).toHaveText([/Shall I refund it/, /^Yes/]);
    await expect(box(page)).toHaveValue('a draft');
    await expect(replies(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.querySelector('agentry-chat')!.shadowRoot!.activeElement?.localName)).toBe('agentry-thread');
    await expect(page.locator('[part=suggestions]')).toBeVisible();
  });

  test('replies go with the message they answer, and return if the app refuses one', async ({ strict: page }) => {
    await start(page);
    const offer = async () => { await set(page, 'agentry-chat', { replies: ['Yes'] }); await expect(replies(page)).toHaveCount(1); };
    await handle(page, run, ...text('m1', 'Shall I?'), done);
    await offer();
    await page.evaluate(() => { (globalThis as any).refuse = true; });
    await replies(page).click();
    await expect(messages(page)).toHaveCount(1);
    await expect(replies(page)).toHaveText(['Yes']);
    await page.evaluate(() => { (globalThis as any).refuse = false; });
    await box(page).fill('No');
    await box(page).press('Enter');
    await expect(replies(page)).toHaveCount(0);
    await offer();
    await handle(page, run, done);
    await expect(replies(page)).toHaveCount(0);
    await offer();
    await handle(page, { type: 'RUN_ERROR' });
    await expect(replies(page)).toHaveCount(0);
    await offer();
    await page.evaluate(() => document.querySelector('agentry-chat')!.clear());
    await expect(replies(page)).toHaveCount(0);
    await page.evaluate(() => document.querySelector('agentry-chat')!.add('agent', 'Shall I?'));
    await offer();
    await set(page, 'agentry-chat', { replies: null });
    await expect(replies(page)).toHaveCount(0);
  });

  test('an app that answers a reply at once can offer the next ones', async ({ strict: page }) => {
    await start(page);
    await page.evaluate(() => {
      const chat = document.querySelector('agentry-chat')!;
      chat.add('agent', 'Shall I?');
      chat.replies = ['Yes'];
      chat.addEventListener('agentry-send', () => { chat.add('agent', 'Done. Anything else?'); chat.replies = ['No, thanks']; });
    });
    await replies(page).click();
    await expect(messages(page)).toHaveText([/Shall I/, /^Yes/, /Anything else/]);
    await expect(replies(page)).toHaveText(['No, thanks']);
  });

  test('a reply never answers an approval', async ({ strict: page }) => {
    await start(page);
    await handle(page, run, { ...done, outcome: { type: 'interrupt', interrupts: [{ id: 'i1', reason: 'confirmation', message: 'Refund it?', responseSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] } }] } });
    await set(page, 'agentry-chat', { replies: ['Yes'] });
    await replies(page).click();
    expect(await heard(page)).toEqual([['agentry-send', { text: 'Yes', files: [] }]]);
    await expect(page.getByRole('button', { name: /approve/i })).toBeVisible();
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

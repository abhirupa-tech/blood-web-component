import type { Page } from '@playwright/test';
import { expect, mount, test } from './helpers.ts';

test.describe('message', () => {
  test('the person sits right in a bubble, the agent in a tint at full width, and sides can change', async ({ strict: page }) => {
    await mount(page, 'message', 'agentry-message', { textContent: 'Hi there', from: 'user' });
    // `+ 0` turns a rounded -0 into 0.
    const box = () => page.locator('.body').evaluate((el) => { const b = el.getBoundingClientRect(), h = (el.getRootNode() as ShadowRoot).host.getBoundingClientRect(); return { start: Math.round(b.left - h.left) + 0, end: Math.round(h.right - b.right) + 0, filled: getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)' }; });
    const set = (props: object) => page.evaluate((p) => { Object.assign(document.querySelector('agentry-message')!, p); }, props);
    const user = await box();
    expect(user).toMatchObject({ end: 0, filled: true });
    expect(user.start).toBeGreaterThan(200);
    await set({ side: 'start' });
    expect(await box()).toMatchObject({ start: 0, filled: true });
    await set({ from: 'agent', side: 'auto' });
    expect(await box()).toEqual({ start: 0, end: 0, filled: true });
    await set({ from: '<b>', side: 'nowhere' });
    expect(await page.evaluate(() => { const m = document.querySelector('agentry-message')!; return [m.from, m.side]; })).toEqual(['agent', 'auto']);
  });

  test('the agent’s and the person’s colours change separately, and the agent’s can be flat', async ({ strict: page }) => {
    await mount(page, 'message', 'agentry-message', { textContent: 'Hi' });
    const look = (from: string, vars: Record<string, string> = {}) => page.evaluate(([from, vars]) => {
      const m = document.querySelector('agentry-message')!;
      m.from = from as 'agent';
      m.removeAttribute('style');
      for (const [k, v] of Object.entries(vars as Record<string, string>)) m.style.setProperty(k, v);
      const { backgroundColor, color, paddingTop } = getComputedStyle(m.shadowRoot!.querySelector('.body')!);
      return [backgroundColor, color, paddingTop];
    }, [from, vars] as const);
    const agent = await look('agent'), user = await look('user');
    expect(agent[0]).not.toBe(user[0]);
    expect(await look('agent', { '--agentry-agent-background': 'rgb(1, 2, 3)', '--agentry-agent-text': 'rgb(4, 5, 6)' })).toEqual(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', agent[2]]);
    expect(await look('user', { '--agentry-agent-background': 'rgb(1, 2, 3)', '--agentry-agent-text': 'rgb(4, 5, 6)', '--agentry-agent-padding': '0' })).toEqual(user);
    expect(await look('user', { '--agentry-user-background': 'rgb(1, 2, 3)', '--agentry-user-text': 'rgb(4, 5, 6)' })).toEqual(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', user[2]]);
    expect(await look('agent', { '--agentry-user-background': 'rgb(1, 2, 3)', '--agentry-user-text': 'rgb(4, 5, 6)' })).toEqual(agent);
    expect(await look('user', { '--agentry-surface': 'rgb(7, 8, 9)' })).toEqual(['rgb(7, 8, 9)', user[1], user[2]]); // as before these had names of their own
    expect(await look('agent', { '--agentry-agent-background': 'transparent', '--agentry-agent-padding': '0' })).toEqual(['rgba(0, 0, 0, 0)', agent[1], '0px']);
    expect((await look('agent', { '--agentry-accent': '#c2512a' }))[0]).not.toBe(agent[0]); // the tint follows the accent
  });

  test('says who wrote it, and when a reply is being written and ready', async ({ strict: page }) => {
    await mount(page, 'message', 'agentry-message', {});
    const status = page.getByRole('status');
    await expect(page.locator('.who')).toHaveText('Agent:');
    await expect(status).toHaveText('');
    await page.evaluate(() => { document.querySelector('agentry-message')!.working = true; });
    await expect(status).toHaveText('Working…');
    await expect(page.locator('.dots')).toBeVisible();
    await page.evaluate(() => { document.querySelector('agentry-message')!.working = false; });
    await expect(page.locator('.dots')).toBeHidden();
    await expect(status).toHaveText('Reply ready');
    await page.evaluate(() => { const m = document.querySelector('agentry-message')!; m.from = 'user'; });
    await expect(page.locator('.who')).toHaveText('You:');
    await page.evaluate(() => { document.querySelector('agentry-message')!.label = 'Asha'; });
    await expect(page.locator('.who')).toHaveText('Asha:');
  });

  test('keeps the line breaks a person typed, without changing elements inside', async ({ strict: page }) => {
    await mount(page, 'message', 'agentry-message', { textContent: 'one\ntwo\nthree', from: 'user' });
    expect(await page.locator('.body').evaluate((el) => (el as HTMLElement).offsetHeight / parseFloat(getComputedStyle(el).lineHeight))).toBeGreaterThan(3);
    await page.evaluate(() => { const p = document.createElement('p'); p.textContent = 'a\nb'; document.querySelector('agentry-message')!.replaceChildren(p); });
    await expect(page.locator('p')).toHaveCSS('white-space-collapse', 'collapse');
  });
});

test.describe('composer', () => {
  const sent = (page: Page) => page.evaluate(() => (globalThis as any).sent);
  const start = async (page: Page, props: Record<string, unknown> = {}) => {
    await mount(page, 'composer', 'agentry-composer', props);
    await page.evaluate(() => {
      const w = globalThis as any;
      w.sent = [];
      document.addEventListener('agentry-send', (e) => { const { text, files } = (e as CustomEvent).detail; w.sent.push([text, ...files.map((f: File) => f.name)]); if (w.refuse) e.preventDefault(); });
      document.addEventListener('agentry-stop', () => w.sent.push('stop'));
    });
  };
  const box = (page: Page) => page.getByRole('textbox', { name: 'Message' });
  const send = (page: Page) => page.getByRole('button', { name: 'Send' });
  const file = (name: string, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from('x') });

  test('Enter sends, Shift+Enter adds a line, and empty text is never sent', async ({ strict: page }) => {
    await start(page);
    await expect(send(page)).toBeDisabled();
    await box(page).fill('   ');
    await box(page).press('Enter');
    expect(await sent(page)).toEqual([]);
    await box(page).fill('');
    await box(page).pressSequentially('one');
    await box(page).press('Shift+Enter');
    await box(page).pressSequentially('two');
    await box(page).press('Enter');
    expect(await sent(page)).toEqual([['one\ntwo']]);
    await expect(box(page)).toHaveValue('');
    await box(page).fill('three');
    await send(page).click();
    expect(await sent(page)).toEqual([['one\ntwo'], ['three']]);
    await expect(box(page)).toBeFocused();
    await expect(send(page)).toBeDisabled();
  });

  test('Enter that picks a word while typing Japanese or Chinese does not send', async ({ strict: page }) => {
    await start(page, { value: 'にほん' });
    const enter = (init: object) => page.evaluate((i) => { document.querySelector('agentry-composer')!.shadowRoot!.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...i })); }, init);
    await enter({ isComposing: true });
    await enter({ keyCode: 229 }); // Safari, just after the word is picked
    expect(await sent(page)).toEqual([]);
    await enter({});
    expect(await sent(page)).toEqual([['にほん']]);
  });

  test('keeps the message when the app cancels sending', async ({ strict: page }) => {
    await start(page, { value: 'offline' });
    await page.evaluate(() => { (globalThis as any).refuse = true; });
    await box(page).press('Enter');
    expect(await sent(page)).toEqual([['offline']]);
    await expect(box(page)).toHaveValue('offline');
  });

  test('Stop replaces Send while the agent works, and a double click on Send does not stop it', async ({ strict: page }) => {
    await start(page, { value: 'go' });
    await page.evaluate(() => { document.addEventListener('agentry-send', () => { document.querySelector('agentry-composer')!.working = true; }); });
    await send(page).dblclick();
    expect(await sent(page)).toEqual([['go']]);
    await expect(send(page)).toBeHidden();
    await box(page).fill('next');
    await box(page).press('Enter');
    expect(await sent(page)).toEqual([['go']]);
    await expect(box(page)).toHaveValue('next');
    const stop = page.getByRole('button', { name: 'Stop' });
    await stop.focus();
    await stop.press('Enter');
    expect(await sent(page)).toEqual([['go'], 'stop']);
    await page.evaluate(() => { document.querySelector('agentry-composer')!.working = false; });
    await expect(box(page)).toBeFocused();
    await expect(send(page)).toBeEnabled();
  });

  test('grows with the text, up to a limit', async ({ strict: page }) => {
    await start(page);
    const height = () => box(page).evaluate((el) => (el as HTMLElement).offsetHeight);
    const one = await height();
    await box(page).fill('a\nb\nc');
    const three = await height();
    expect(three).toBeGreaterThan(one * 1.8);
    await box(page).fill('a\n'.repeat(200));
    const most = await height();
    expect(most).toBeGreaterThan(three);
    expect(most).toBeLessThan(300);
    await box(page).press('Enter');
    expect(await height()).toBe(one);
  });

  test('files are added, listed, removed and sent, and only when the app allows them', async ({ strict: page }) => {
    await start(page);
    await expect(page.getByRole('button', { name: 'Attach files' })).toBeHidden();
    await page.evaluate(() => { Object.assign(document.querySelector('agentry-composer')!, { attach: true, accept: '.txt, image/*' }); });
    const pick = async (...files: ReturnType<typeof file>[]) => {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Attach files' }).click();
      await (await chooser).setFiles(files);
    };
    await pick(file('a.txt'), file('b.PNG', 'image/png'));
    await pick(file('c.txt'));
    await expect(page.getByRole('listitem')).toHaveText(['a.txt', 'b.PNG', 'c.txt']);
    await page.getByRole('button', { name: 'Remove a.txt' }).click();
    await expect(page.getByRole('button', { name: 'Remove b.PNG' })).toBeFocused();
    await send(page).click(); // files alone are enough
    expect(await sent(page)).toEqual([['', 'b.PNG', 'c.txt']]);
    await expect(page.getByRole('listitem')).toHaveCount(0);
  });

  test('pasted and dropped files follow the same rules, and copied text stays text', async ({ strict: page }) => {
    await start(page, { attach: true, accept: 'image/*' });
    const give = (type: 'paste' | 'drop', names: string[], text = '') => page.evaluate(([type, names, text]) => {
      const data = new DataTransfer();
      for (const n of names) data.items.add(new File(['x'], n, { type: n.endsWith('.png') ? 'image/png' : 'application/pdf' }));
      if (text) data.setData('text/plain', text);
      const e = type === 'paste' ? new Event('paste', { bubbles: true, composed: true, cancelable: true }) : new Event('drop', { bubbles: true, composed: true, cancelable: true });
      Object.defineProperty(e, type === 'paste' ? 'clipboardData' : 'dataTransfer', { value: data });
      document.querySelector('agentry-composer')!.shadowRoot!.querySelector('textarea')!.dispatchEvent(e);
      return e.defaultPrevented;
    }, [type, names, text] as const);
    expect(await give('paste', ['cells.png'], 'A1 B1')).toBe(false); // a spreadsheet copies a picture along with its text
    expect(await give('paste', ['shot.png'])).toBe(true);
    expect(await give('drop', ['photo.png', 'report.pdf'])).toBe(true);
    await expect(page.getByRole('listitem')).toHaveText(['shot.png', 'photo.png']);
    await expect(page.getByRole('status')).toHaveText('This chat can’t take report.pdf.');
  });
});

test.describe('composer on a touch screen', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright cannot emulate a touch pointer in Firefox');
  test.use({ hasTouch: true, isMobile: true });
  test('Enter adds a line, because on-screen keyboards have no Shift+Enter', async ({ strict: page }) => {
    await mount(page, 'composer', 'agentry-composer', { value: 'a' });
    await page.evaluate(() => { document.addEventListener('agentry-send', () => { throw new Error('sent'); }); });
    await page.getByRole('textbox').press('End');
    await page.getByRole('textbox').press('Enter');
    await expect(page.getByRole('textbox')).toHaveValue('a\n');
    expect(await page.getByRole('textbox').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16); // smaller text makes iPhones zoom in
  });
});

test.describe('thread', () => {
  const start = async (page: Page, lines = 60) => {
    await mount(page, 'thread', 'agentry-thread', {});
    await page.evaluate((lines) => {
      const t = document.querySelector('agentry-thread')!;
      t.style.height = '300px';
      for (let i = 0; i < lines; i++) t.append(Object.assign(document.createElement('p'), { textContent: `line ${i}` }));
    }, lines);
    await frames(page);
  };
  const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r)))));
  const grow = async (page: Page) => { await page.evaluate(() => { document.querySelector('agentry-thread')!.lastElementChild!.append(' more'.repeat(400)); }); await frames(page); };
  const left = (page: Page) => page.locator('.scroll').evaluate((el) => Math.round(el.scrollHeight - el.clientHeight - el.scrollTop));
  const top = (page: Page) => page.locator('.scroll').evaluate((el) => el.scrollTop);
  const button = (page: Page) => page.getByRole('button', { name: 'Jump to latest' });

  test('follows new text, stays put when the reader scrolls up, and follows again at the bottom', async ({ strict: page }) => {
    await start(page);
    expect(await left(page)).toBeLessThanOrEqual(1);
    await grow(page);
    expect(await left(page)).toBeLessThanOrEqual(1);
    await expect(button(page)).toBeHidden();

    await page.locator('.scroll').hover();
    await page.mouse.wheel(0, -200);
    await expect(button(page)).toBeVisible();
    await expect.poll(() => left(page)).toBeGreaterThan(150);
    await page.waitForTimeout(300); // the wheel settles
    const before = await top(page);
    await grow(page);
    expect(await top(page)).toBe(before);

    await button(page).click();
    await expect.poll(() => left(page)).toBeLessThanOrEqual(1);
    await expect(button(page)).toBeHidden();
    await expect(page.getByRole('region', { name: 'Conversation' })).toBeFocused();
    await grow(page);
    expect(await left(page)).toBeLessThanOrEqual(1);
  });

  test('a small scroll up during a fast reply is enough to stop following', async ({ strict: page }) => {
    await start(page);
    await page.evaluate(async () => {
      const t = document.querySelector('agentry-thread')!, scroll = t.shadowRoot!.querySelector('.scroll')!;
      for (let i = 0; i < 20; i++) {
        t.lastElementChild!.append(' more'.repeat(60));
        if (i === 5) scroll.scrollTop -= 10;
        await new Promise((r) => requestAnimationFrame(r));
      }
    });
    expect(await page.evaluate(() => document.querySelector('agentry-thread')!.following)).toBe(false);
    expect(await left(page)).toBeGreaterThan(100);
  });

  test('keeps following when content shrinks, the box resizes, or it moves in the page', async ({ strict: page }) => {
    await start(page);
    await page.evaluate(() => { const t = document.querySelector('agentry-thread')!; for (let i = 0; i < 20; i++) t.lastElementChild!.remove(); });
    await frames(page);
    await grow(page);
    expect(await left(page)).toBeLessThanOrEqual(1);
    await page.evaluate(() => { document.querySelector('agentry-thread')!.style.height = '150px'; }); // as when a phone keyboard opens
    await frames(page);
    expect(await left(page)).toBeLessThanOrEqual(1);
    await page.evaluate(() => { const t = document.querySelector('agentry-thread')!, d = document.createElement('div'); t.before(d); d.append(t); });
    await frames(page);
    expect(await left(page)).toBeLessThanOrEqual(1);
  });

  test('the app can jump to the latest message, and a short thread has no button', async ({ strict: page }) => {
    await start(page);
    await page.locator('.scroll').evaluate((el) => { el.scrollTop = 0; });
    await expect(button(page)).toBeVisible();
    await page.evaluate(() => document.querySelector('agentry-thread')!.scrollToLatest());
    await expect.poll(() => left(page)).toBeLessThanOrEqual(1);
    await page.evaluate(() => document.querySelector('agentry-thread')!.replaceChildren('Hi'));
    await frames(page);
    await expect(button(page)).toBeHidden();
  });
});

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build, type Plugin } from 'esbuild';
import { expect, test as base } from '@playwright/test';
// @ts-ignore plain JavaScript
import { COMPONENTS } from '../site/src/catalog.js';
// @ts-ignore plain JavaScript
import { code } from '../site/src/code.js';

const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const names: string[] = COMPONENTS.map((c: any) => c.name);

/** Fails on any script error, blocked resource or request to another host. */
const test = base.extend<{ problems: string[] }>({
  problems: [async ({ page, browserName }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
    page.on('request', (r) => { if (!/^(http:\/\/localhost:4173\/|data:|blob:|about:)/.test(r.url())) problems.push(`request: ${r.url()}`); });
    page.on('console', (m) => { if (/Content Security Policy|TrustedHTML/i.test(m.text())) problems.push(m.text()); });
    if (browserName === 'chromium') await page.addInitScript({ path: axe }); // the page's own policy blocks adding it later
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});
test.skip(!process.env.CI && !existsSync(new URL('../site-dist/index.html', import.meta.url)), 'Build it first: npm run site');

const violations = (page: any) => page.evaluate(async () => (await (globalThis as any).axe.run(document, { iframes: false })).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => `${n.target.join(' ')} ${n.failureSummary}`).slice(0, 3).join(' | ')}`));
const open = async (page: any, path: string, ready = 'html[data-ready]') => { await page.goto(`/site-dist/${path}`); await page.waitForSelector(ready); };
/** Tiles whose component is cut off. The thread and table scroll, so they may be. */
const cut = (page: any) => page.$$eval('.tile:not(.t-thread, .t-table)', (tiles: Element[]) => tiles.filter((t) => t.scrollHeight > t.clientHeight + 1 || t.firstElementChild!.scrollHeight > t.firstElementChild!.clientHeight + 3).map((t) => t.className));
const overflow = (page: any) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the landing page: approving the refund changes the other components', async ({ page }) => {
  await open(page, 'index.html');
  await expect(page.locator('#plan')).toContainText('Waiting for you');
  await page.waitForTimeout(600); // a request ignores clicks at first, so nobody answers it by accident
  await page.locator('#request').getByRole('button', { name: 'Approve' }).click();
  await expect(page.locator('#plan')).toContainText('Approved by you');
  await expect(page.locator('#call')).toContainText('send_refund');
  await expect(page.locator('#thread')).toContainText('€40 is on its way');
  expect(await cut(page)).toEqual([]);
  await page.locator('#again').click();
  await expect(page.locator('#plan')).toContainText('Waiting for you');
  await page.waitForTimeout(600);
  await page.locator('#request').getByRole('button', { name: 'Deny' }).click();
  await expect(page.locator('#plan')).toContainText('You said no');
});

test('the landing page: a suggestion fills the chat input, and sending it starts over', async ({ page }) => {
  await open(page, 'index.html');
  await page.locator('#suggestions').getByRole('button', { name: 'Change the address' }).click();
  await page.keyboard.press('Enter');
  await expect(page.locator('#message')).toContainText('Change the address');
  await expect(page.locator('#thread')).toContainText('Change the address');
});

test('the landing page fits a phone and follows accessibility rules', async ({ page, browserName }) => {
  for (const width of [1280, 820, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await open(page, 'index.html');
    expect(await overflow(page)).toBe(0);
    expect(await cut(page)).toEqual([]);
    if (browserName !== 'chromium') continue;
    expect(await violations(page), `${width}px`).toEqual([]);
  }
});

test('old Storybook links still work', async ({ page, problems }) => {
  await page.route('**/site-dist/storybook/**', (r) => r.fulfill({ contentType: 'text/html', body: 'Storybook' }));
  await page.goto('/site-dist/index.html?path=/docs/components-plan--docs');
  await page.waitForURL('**/site-dist/storybook/?path=/docs/components-plan--docs');
  problems.length = 0; // leaving early stops the first page's downloads, which WebKit reports as errors
});

test('under the hood: every step shows real values, on a screen and on a phone', async ({ page, browserName }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, 'index.html', '#under-the-hood[data-ready]');
    const steps = page.locator('#steps button'), real = page.locator('#readout');
    for (const [i, text] of ['16 pieces', '0 ways out', '20 instructions', 'plain text, not in the list', 'Refund approved', 'instead of'].entries()) {
      await steps.nth(i).click();
      await expect(steps.nth(i)).toHaveAttribute('aria-current', 'step');
      await expect(real).toContainText(text);
      expect(await overflow(page)).toBe(0);
      if (browserName === 'chromium') expect(await violations(page), `step ${i + 1}, ${width}px`).toEqual([]);
    }
    // Only the change is sent.
    const [sent, whole] = (await real.textContent())!.match(/(\d+) bytes/g)!.map((b) => parseInt(b, 10));
    expect(sent).toBeLessThan(whole! / 2);
  }
});

for (const webgl of [true, false]) test(`under the hood: takes 40% of a large screen, and fits on a small one${webgl ? '' : ', without WebGL'}`, async ({ page }) => {
  if (!webgl) await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, { apply: (f, self, args) => (args[0] === 'webgl2' ? null : Reflect.apply(f, self, args)) }); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'index.html', '#under-the-hood[data-ready]');
  // Firefox has no WebGL in CI, so there the note takes the place of the 3D view.
  const flat = await page.evaluate(() => document.documentElement.classList.contains('flat'));
  if (!webgl) expect(flat).toBe(true);
  for (const [width, height, most] of [[1920, 1080, 0.4], [1280, 720, 0.4], [1000, 700, 0.4], [768, 1024, 0.8], [390, 844, 0.85], [360, 640, 1]] as const) {
    await page.setViewportSize({ width, height });
    for (let i = 0; i < 6; i++) {
      await page.locator('#steps button').nth(i).click();
      const at = await page.evaluate(() => {
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        return { tall: box('#under-the-hood').height, scene: box('#scene').height, spare: box('.step').bottom - box('#step-text').bottom };
      });
      expect(at.tall, `step ${i + 1}, ${width}px`).toBeLessThanOrEqual(height * most + 0.5);
      if (flat) await expect(page.locator('.no-3d')).toBeVisible(); else expect(at.scene).toBeGreaterThan(160);
      expect(at.spare, 'the explanation is never cut off').toBeGreaterThanOrEqual(-0.5);
    }
  }
});

test('under the hood: your own text goes through the real engine, whatever it is', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'index.html', '#under-the-hood[data-ready]');
  const odd = ['Hello', '[a]: https://example.com', '```js\nlet a = 1', '| a | b |\n| - | - |\n| 1 | 2 |', '> - 1. deep\n>   - 👩‍💻 ok', '![x](https://example.com/x.png) [y](javascript:alert(1))', 'שלום **עולם**', '-'.repeat(220), 'a\u0000b <iframe src=x>', '文'.repeat(200)];
  for (const text of odd) {
    await page.getByText('Try your own text').click();
    await page.locator('#own').fill(text);
    await page.getByRole('button', { name: 'Use this text' }).click();
    for (let i = 1; i < 6; i++) { await page.getByRole('button', { name: 'Next step' }).click(); await page.waitForTimeout(30); }
    await expect(page.locator('#step-title')).toHaveText('Only the change moves');
  }
  await expect(page.getByRole('button', { name: 'Next step' })).toBeDisabled();
  await page.getByText('Try your own text').click();
  await page.getByRole('button', { name: 'Use the example' }).click();
  await expect(page.locator('#own')).toBeHidden(); // out of the way of the result
  await expect(page.locator('#readout')).toContainText('16 pieces');
  await page.locator('#play').click();
  await expect(page.locator('#step-title')).toHaveText('Into a sealed module');
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveText('Play');
});

test('under the hood: without WebGL the steps still work', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, { apply: (f, self, args) => (args[0] === 'webgl2' ? null : Reflect.apply(f, self, args)) }); });
  await open(page, 'index.html', '#under-the-hood[data-ready]');
  await expect(page.locator('.no-3d')).toBeVisible();
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('#readout')).toContainText('0 ways out');
});

test('the chat is marked as work in progress', async ({ page }) => {
  await open(page, 'components.html#chat');
  await expect(page.locator('#wip')).toBeVisible();
  await expect(page.locator('#menu .wip')).toHaveCount(1);
  await page.locator('#menu').getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(page.locator('#wip')).toBeHidden();
});

test('the line around the focused chat input is never cut off', async ({ page }) => {
  await open(page, 'components.html#chat');
  // A plain mouse click: WebKit names the outer element for text boxes this deep, which Playwright's own click refuses.
  const box = page.locator('agentry-chat textarea');
  await box.scrollIntoViewIfNeeded();
  const at = (await box.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(box).toBeFocused();
  const ring = await page.locator('agentry-chat agentry-composer').evaluate((box: Element) => { const s = getComputedStyle(box); return parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth); });
  expect(ring).toBeLessThanOrEqual(0);
});

for (const name of names) {
  test(`the ${name} page works, in light, dark and on a phone`, async ({ page, browserName }) => {
    for (const [query, width] of [['', 1280], ['?scheme=dark&accent=rust', 1280], ['', 390]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('about:blank');
      await open(page, `components.html#${name}${query}`);
      const example = page.locator('#stage > :first-child');
      await expect(example).toBeVisible();
      await page.waitForTimeout(300); // tables and Markdown load
      expect((await example.boundingBox())!.height).toBeGreaterThan(20);
      expect(await overflow(page)).toBe(0);
      if (browserName === 'chromium') {
        expect(await violations(page), `${query} ${width}px`).toEqual([]);
      }
    }
    // Every control changes the example without an error.
    for (const box of await page.locator('#properties input[type=checkbox]').all()) { await box.focus(); await page.keyboard.press('Space'); }
    await expect(page.locator('#code')).toContainText(`agentry-${name}`);
  });
}

test('controls change the example and its code, and broken JSON keeps the last value', async ({ page }) => {
  await open(page, 'components.html#tool-call');
  const example = page.locator('#stage > :first-child');
  await page.getByRole('button', { name: 'Failed', exact: true }).click();
  await expect(example).toHaveJSProperty('status', 'failed');
  await expect(page.locator('#code')).toContainText("status: 'failed'");
  await page.getByLabel('Args', { exact: true }).fill('{ "a": ');
  await expect(page.locator('#properties')).toContainText('isn’t complete JSON');
  await expect(example).toHaveJSProperty('args', '{"status":"open","limit":5}');
  await page.getByLabel('Args', { exact: true }).fill('{ "a": 1 }');
  await expect(example).toHaveJSProperty('args', '{"a":1}');
});

test('each tool call state shows what comes next, greyed out and out of reach', async ({ page }) => {
  await open(page, 'components.html#tool-call');
  const call = page.locator('#stage > agentry-tool-call'), next = page.locator('#stage .around');
  const pick = (name: string) => page.locator('#properties').getByRole('button', { name, exact: true }).click();
  await expect(next).toContainText('Which one is this about?');
  await pick('Failed');
  await expect(call).toContainText('did not answer within 30 seconds'); // the reason
  await expect(next).toContainText('There are two ways around it');
  await expect(next.locator('agentry-suggestions')).toContainText('Try again');
  await expect(page.getByLabel('Result', { exact: true })).toHaveValue(/did not answer/);
  await pick('Waiting');
  await expect(call).toHaveJSProperty('result', null);
  await expect(next).toContainText('Which Ana do you mean?');
  expect(await next.locator('agentry-suggestions').evaluate((s) => { const b = s.shadowRoot!.querySelector('button')!; b.focus(); return s.shadowRoot!.activeElement === b; })).toBe(false);
  await expect(page.locator('#code')).not.toContainText('Ana'); // it isn't part of the component
  await pick('Running');
  await expect(next).toHaveCount(0);
  await page.getByLabel('Result', { exact: true }).fill('My own result');
  await pick('Done');
  await expect(call).toContainText('My own result');
});

test('the input menu is put together with switches, and the code follows', async ({ page }) => {
  await open(page, 'components.html#composer');
  const lines = page.locator('#properties').getByRole('group', { name: 'Menu' });
  await lines.getByLabel('Plugins').uncheck();
  await lines.getByLabel('Take a photo').check();
  await page.locator('#stage').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('#stage').getByRole('menu').first()).toHaveText(/Add files or photos.*Slash commands.*Take a photo.*Saved replies/);
  await expect(lines.getByLabel(/Search the web|Add an order/)).toHaveCount(0);
  await expect(page.locator('#stage').getByText('Plugins')).toHaveCount(0);
  await expect(page.locator('#code')).toContainText("label: 'Take a photo'");
  await lines.getByLabel('Menu as JSON').fill('[{ "id": "x", "label": "My own line" }]');
  await expect(lines.getByLabel('Add files or photos')).not.toBeChecked();
  await page.locator('#stage').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('menuitem', { name: 'My own line' }).click();
  await expect(page.locator('#heard')).toContainText('agentry-pick: {"id":"x"}');
});

test('style stays between components and goes in the link; typed text does not', async ({ page }) => {
  await open(page, 'components.html#composer');
  await page.getByRole('button', { name: 'Plum' }).click();
  await page.getByLabel('Corner radius').fill('4');
  await page.getByLabel('Placeholder').fill('secret words');
  await page.locator('#menu').getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plan');
  await expect(page).toHaveURL(/#plan\?accent=plum&radius=4$/);
  await page.reload();
  expect(await page.locator('#stage').evaluate((s) => [s.style.getPropertyValue('--agentry-accent'), s.style.getPropertyValue('--agentry-radius')])).toEqual(['#835c85', '4px']);
  await page.getByRole('button', { name: 'Style', exact: true }).click();
  await expect(page.locator('#code')).toContainText('--agentry-radius: 4px;');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page).toHaveURL(/#plan$/);
});

test('the chat example answers, and Replay streams the reply again', async ({ page }) => {
  await open(page, 'components.html#chat');
  await page.locator('#stage').getByRole('textbox').fill('Hello');
  await page.keyboard.press('Enter');
  await expect(page.locator('#heard')).toContainText('agentry-send');
  await expect(page.locator('#stage')).toContainText('The layout is real.', { timeout: 10_000 });
  await open(page, 'components.html#reasoning');
  await page.locator('#replay').click();
  await expect(page.locator('#stage')).toContainText('so the money goes back there.', { timeout: 10_000 });
});

test('the live test sends one answer to all three and marks the one that was first', async ({ page, problems }) => {
  test.slow();
  await open(page, 'index.html');
  await page.locator('#race').scrollIntoViewIfNeeded();
  await expect(page.locator('.lane').first()).toBeHidden();
  await page.getByRole('button', { name: 'Play the live test' }).click();
  await expect(page.locator('.lane').first()).toBeVisible();
  expect(await page.$$eval('.lane', (l) => l.map((x) => (x as HTMLElement).dataset.name))).toEqual(['Streamdown', 'agentry-ui', 'CopilotKit']);
  // Nobody presses Send here: the drawn pointer does.
  await expect(page.locator('#race-send')).toHaveText('Send again', { timeout: 60_000 });
  const lanes = await page.$$eval('.lane', (l) => l.map((x) => ({ first: x.classList.contains('first'), seconds: parseFloat(/[\d.]+/.exec(x.querySelector('.lane-state')!.textContent!)![0]) })));
  const best = Math.min(...lanes.map((l) => l.seconds));
  // The mark follows the clock, whoever wins. Nobody gets it when it's too close to call.
  for (const l of lanes) if (l.first) expect(l.seconds).toBe(best);
  expect(lanes.filter((l) => l.first).length).toBeLessThanOrEqual(1);
  for (const f of page.frames().slice(1)) await expect(f.locator('#chat')).toContainText('That is the whole report.');
  // Chats watch their own size to scroll along. WebKit reports it when that takes one more frame. Nothing is lost, and anything else still fails.
  problems.splice(0, problems.length, ...problems.filter((p) => p !== 'error: ResizeObserver loop completed with undelivered notifications.'));
});

test('the live test on a phone keeps all three chats on the screen, and works without motion', async ({ page, problems }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 664 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'index.html');
  await page.getByRole('button', { name: 'Play the live test' }).click();
  await expect(page.locator('#race-send')).toHaveText('Send again', { timeout: 60_000 });
  for (const frame of await page.locator('.lane iframe').all()) await expect(frame).toBeInViewport();
  expect(await overflow(page)).toBe(0);
  problems.splice(0, problems.length, ...problems.filter((p) => p !== 'error: ResizeObserver loop completed with undelivered notifications.'));
});

// The code people copy has to run. Each version must give the element the values the page shows.
const vue: Plugin = {
  name: 'vue',
  setup(b) {
    b.onResolve({ filter: /^example\.vue$/ }, (a) => ({ path: a.path, namespace: 'vue', pluginData: a.pluginData }));
    b.onLoad({ filter: /./, namespace: 'vue' }, async () => {
      const { compileScript, parse } = await import('vue/compiler-sfc');
      const { descriptor } = parse((b.initialOptions.define as any).SOURCE ? JSON.parse((b.initialOptions.define as any).SOURCE) : '');
      const { content } = compileScript(descriptor, { id: 'x', inlineTemplate: true, templateOptions: { compilerOptions: { isCustomElement: (t) => t.startsWith('agentry-') } } });
      return { contents: content, resolveDir: process.cwd(), loader: 'js' };
    });
  },
};
const library: Plugin = { name: 'library', setup(b) { b.onResolve({ filter: /^agentry-ui\// }, (a) => ({ path: a.path.replace(/^agentry-ui\/(.+)$/, '/dist/$1.js'), external: true })); } };
const style = { accent: '#5f6975', radius: 16, space: 1, shadow: true };

for (const lang of ['html', 'react', 'vue']) {
  test(`the ${lang} code of every component runs`, async ({ page }) => {
    for (const c of COMPONENTS) {
      const source: string = code(lang, c, c.props, style);
      let body = '<div id="app"></div><script type="module" src="/test/example.js"></script>', script = '';
      if (lang === 'html') body = source.replaceAll(/'agentry-ui\/([\w-]+)'/g, "'/dist/$1.js'");
      else {
        const entry = lang === 'react' ? `${source}\nimport { createElement } from 'react'; import { createRoot } from 'react-dom/client'; createRoot(document.querySelector('#app')).render(createElement(Example));` : `import { createApp } from 'vue'; import App from 'example.vue'; createApp(App).mount('#app');`;
        const out = await build({ stdin: { contents: entry, loader: 'jsx', resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', jsx: 'automatic', logLevel: 'error', plugins: [vue, library], define: { 'process.env.NODE_ENV': '"production"', __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false', SOURCE: JSON.stringify(source.replace('<script setup>', '<script setup>\nconst { sendToAgent, fillChatInput } = globalThis;')) } });
        script = out.outputFiles[0]!.text;
      }
      await page.unrouteAll();
      await page.route('**/test/example.js', (r) => r.fulfill({ contentType: 'text/javascript', body: script }));
      await page.route('**/test/orders.csv', (r) => r.fulfill({ contentType: 'text/csv', body: 'Order,Item,Arrived,Paid\n1,Lamp,today,40' }));
      await page.route('**/test/example.html', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><title>x</title><script>globalThis.sendToAgent = (d) => { globalThis.sent = d; }; globalThis.fillChatInput = sendToAgent;</script>${body}` }));
      await page.goto('/test/example.html');
      const element = page.locator(`agentry-${c.name}`).first();
      for (const [k, v] of Object.entries(c.props)) await expect(element, `${c.name}.${k}`).toHaveJSProperty(k, k === 'args' ? JSON.stringify(v) : v); // tool calls keep their inputs as text
      expect(await element.locator('agentry-message').count(), c.name).toBe(c.name === 'thread' ? c.children.length : 0);
      if (c.name === 'suggestions') {
        await element.getByRole('button').first().click();
        expect(await page.evaluate(() => (globalThis as any).sent)).toBe('Refund order 1042');
      }
    }
  });
}

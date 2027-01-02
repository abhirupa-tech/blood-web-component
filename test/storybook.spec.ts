import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

// Every story opens without errors and passes axe's accessibility rules, in both colour schemes.
const index = new URL('../storybook-static/index.json', import.meta.url);
const stories: { id: string; type: string; title: string; name: string }[] = existsSync(index) ? Object.values(JSON.parse(readFileSync(index, 'utf8')).entries) : [];
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

test.skip(!stories.length, 'Build it first: npm run storybook:build');
test.skip(({ browserName }) => browserName !== 'chromium', 'Accessibility rules give the same answer in every browser');
for (const { id, title, name, type } of stories.filter((s) => s.type === 'story' || s.title === 'Start here')) {
  test(`${title}, ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!/^(http:\/\/localhost:4173\/|data:|blob:)/.test(r.url())) errors.push(`request: ${r.url()}`); });
    for (const scheme of ['light', 'dark']) {
      await page.goto(`/storybook-static/iframe.html?id=${id}&viewMode=${type}&globals=scheme:${scheme}`);
      await page.waitForFunction(() => document.body.classList.contains('sb-show-main'));
      const root = page.locator(type === 'docs' ? '#storybook-docs' : '#storybook-root');
      await expect(root.locator(':scope > *').first()).toBeAttached();
      await page.waitForTimeout(700); // modules load and short streams start
      // Letters that are still fading in are faint for a moment, so wait until the text has arrived.
      await page.waitForFunction(() => {
        const live = (root: ParentNode): boolean => !!root.querySelector('.live') || [...root.querySelectorAll('*')].some((e) => e.shadowRoot && live(e.shadowRoot));
        return !live(document);
      });
      await page.addScriptTag({ path: axe });
      const found = await root.evaluate(async (root) => (await (globalThis as any).axe.run(root, { rules: { region: { enabled: false } } })).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => `${n.target.join(' ')} ${n.failureSummary}`).slice(0, 3).join(' | ')}`));
      expect(found, scheme).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

test('the menu lists one page per component, without its examples', async ({ page }) => {
  await page.goto('/storybook-static/index.html');
  const menu = page.locator('#storybook-explorer-tree');
  await expect(menu.locator('[data-item-id="security-lab--lab"]')).toBeVisible();
  const pages = stories.filter((s) => s.title.startsWith('Components/') && s.type === 'docs').map((s) => s.id);
  expect(pages).toHaveLength(15);
  const shown = await menu.locator('[data-item-id^="components-"]').evaluateAll((items) => items.map((i) => (i as HTMLElement).dataset.itemId));
  expect(shown.sort()).toEqual(pages.sort());
});

test('any accent stays readable, in light and dark', async ({ page }) => {
  await page.goto('/storybook-static/iframe.html?id=theming--default&viewMode=story');
  await expect(page.locator('agentry-markdown a')).toBeVisible();
  await page.addScriptTag({ path: axe });
  const found = await page.evaluate(async () => {
    const out: string[] = [], root = document.documentElement;
    const request = document.querySelector('agentry-request')!.shadowRoot!;
    request.querySelectorAll('.actions button').forEach((b) => b.setAttribute('aria-pressed', 'true')); // filled with the accent
    for (const scheme of ['light', 'dark']) for (const accent of ['#ffe600', '#00ff88', '#ffffff', '#000000', '#0a0a40', '#ff0055', '#7a3cff']) {
      root.dataset.scheme = scheme;
      root.style.setProperty('--agentry-accent', accent);
      await new Promise((r) => setTimeout(r, 250)); // colours fade
      const { violations, passes } = await (globalThis as any).axe.run('#storybook-root', { runOnly: ['color-contrast'] });
      if (!passes.length) out.push('nothing was checked');
      for (const n of violations.flatMap((v: any) => v.nodes)) out.push(`${scheme} ${accent} ${n.target.join(' ')} ${n.failureSummary}`);
    }
    return out;
  });
  expect(found).toEqual([]);
});

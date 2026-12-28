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
      await page.addScriptTag({ path: axe });
      const found = await root.evaluate(async (root) => (await (globalThis as any).axe.run(root, { rules: { region: { enabled: false } } })).violations.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => `${n.target.join(' ')} ${n.failureSummary}`).slice(0, 3).join(' | ')}`));
      expect(found, scheme).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

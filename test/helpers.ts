import { expect, test as base, type Page } from '@playwright/test';

/** A page that fails the test on any script error, policy violation or request to another host. */
export const test = base.extend<{ strict: Page }>({
  strict: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
    page.on('dialog', (d) => { problems.push(`dialog: ${d.message()}`); void d.dismiss(); });
    page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4173/')) problems.push(`request: ${r.url()}`); });
    page.on('console', (m) => { if (/Content Security Policy|TrustedHTML/i.test(m.text())) problems.push(m.text()); });
    await page.goto('/test/page.html');
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

/** Loads an entry and adds one element to the page. */
export async function mount(page: Page, entry: string, tag: string, props: Record<string, unknown> = {}): Promise<void> {
  await page.evaluate(async ([entry, tag, props]) => {
    await import(`/dist/${entry}.js`);
    const el = document.createElement(tag as string);
    Object.assign(el, props);
    document.querySelector('#main')!.replaceChildren(el);
  }, [entry, tag, props] as const);
}

/** Waits until the Markdown module has rendered `text`, without the plain-text fallback. */
export async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const c = document.querySelector('agentry-markdown')!.shadowRoot!.querySelector('.content')!;
    return !c.querySelector(':scope > .source');
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export const html = (page: Page): Promise<string> =>
  page.evaluate(() => document.querySelector('agentry-markdown')!.shadowRoot!.querySelector('.content')!.innerHTML);

import { readFileSync } from 'node:fs';
import { expect, test } from './helpers.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every example in the skill file runs', async ({ strict: page }) => {
  const examples = [...read('skills/agentry-ui/SKILL.md').matchAll(/^```js example\n([\s\S]*?)^```$/gm)].map((m) => m[1]!.replaceAll(/(['"])agentry-ui\/([\w-]+)\1/g, "'/dist/$2.js'"));
  expect(examples.length).toBeGreaterThan(5);
  let n = 0;
  await page.route('**/test/example-*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: examples[+/(\d+)\.js/.exec(r.request().url())![1]!]! }));
  for (const _ of examples) {
    const heights = await page.evaluate(async (n) => {
      document.body.replaceChildren();
      await import(`/test/example-${n}.js`);
      await new Promise((r) => setTimeout(r, 300));
      return [...document.body.children].map((e) => `${e.localName} ${e.matches(':defined') && (e as HTMLElement).offsetHeight > 0}`);
    }, n++);
    expect(heights.length).toBeGreaterThan(0);
    for (const h of heights) expect(h).toContain('true');
  }
});

test('custom-elements.json matches the elements', async ({ strict: page }) => {
  const manifest = JSON.parse(read('custom-elements.json')).modules.map((m: any) => m.declarations[0]);
  const actual = await page.evaluate(async (tags) => {
    await import('/dist/index.js' as string);
    return tags.map((tag: string) => {
      const proto = customElements.get(tag)!.prototype;
      const all = Object.entries(Object.getOwnPropertyDescriptors(proto));
      const own = all.filter(([k]) => !/^(constructor|connectedCallback|disconnectedCallback)$/.test(k));
      return { fields: own.filter(([, d]) => d.get).map(([k]) => k).sort(), methods: own.filter(([, d]) => typeof d.value === 'function').map(([k]) => k).sort() };
    });
  }, manifest.map((d: any) => d.tagName));
  const names = (d: any, kind: string) => d.members.filter((m: any) => m.kind === kind).map((m: any) => m.name).sort();
  expect(actual).toEqual(manifest.map((d: any) => ({ fields: names(d, 'field'), methods: names(d, 'method') })));
  // Events, parts and variables must appear in the source.
  const source = ['shell/element', 'shell/hidden', 'shell/links', 'markdown', 'sources', 'diff', 'reasoning', 'json', 'tool-call', 'request', 'table', 'message', 'composer', 'menu', 'thread', 'suggestions', 'plan', 'chat'].map((f) => read(`src/${f}.ts`)).join('\n');
  for (const d of manifest) {
    for (const e of d.events) expect(source).toContain(`'${e.name}'`);
    for (const p of d.cssParts) expect(source).toContain(`part: '${p.name}'`);
    for (const v of d.cssProperties) expect(source).toContain(`var(${v.name},`);
  }
});

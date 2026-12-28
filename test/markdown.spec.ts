import { createRequire } from 'node:module';
import { expect, html, mount, settled, test } from './helpers.ts';

const spec = createRequire(import.meta.url)('commonmark-spec') as { tests: { markdown: string; html: string; section: string; number: number }[] };
// The spec writes tabs as arrows.
const examples = spec.tests.map((t) => ({ ...t, markdown: t.markdown.replaceAll('→', '\t'), html: t.html.replaceAll('→', '\t') }));

test('renders common elements', async ({ strict: page }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: '# Hi *you*\n\n3. a\n4. b\n\n- [x] done\n- [ ] not\n\n| a | b |\n|---|--:|\n| 1 | ~~2~~ |\n\n```ts\nlet x = 1 < 2;\n```\n' });
  await settled(page);
  const out = await html(page);
  expect(out).toContain('<h1>Hi <em>you</em></h1>');
  expect(out).toContain('<ol start="3"><li>a</li><li>b</li></ol>');
  expect(out).toContain('aria-label="Done"');
  expect(out).toContain('<td class="end"><del>2</del></td>');
  expect(out).toContain('<code data-language="ts">let x = 1 &lt; 2;\n</code>');
});

test('matches the CommonMark examples', async ({ strict: page, context }) => {
  await mount(page, 'markdown', 'agentry-markdown', { value: 'x' });
  await settled(page);
  const outputs = await page.evaluate((sources) => {
    const el = document.querySelector('agentry-markdown')!;
    return sources.map((s) => { el.value = s; return el.shadowRoot!.querySelector('.content')!.innerHTML; });
  }, examples.map((t) => t.markdown));
  const blank = await context.newPage(); // the strict page can't parse HTML at all
  const wrong = await blank.evaluate((pairs) => {
    const normal = (html: string): string => {
      const body = new DOMParser().parseFromString(html, 'text/html').body;
      for (const n of body.querySelectorAll('span.image, img')) n.replaceWith('🖼');
      for (const n of body.querySelectorAll('.scroll')) n.replaceWith(...n.childNodes);
      const walk = (n: Node, pre: boolean): string => {
        if (n.nodeType === 3) return pre ? n.nodeValue! : n.nodeValue!.replace(/\s+/g, ' ');
        const tag = n.nodeName.toLowerCase();
        const kids = [...n.childNodes].map((c) => walk(c, pre || tag === 'pre')).join('');
        const start = tag === 'ol' ? (n as HTMLOListElement).start : '';
        return `<${tag}${start}>${kids}</${tag}>`;
      };
      const block = '(?:p|h[1-6]|ul|ol\\d*|li|blockquote|pre|hr|body|table|thead|tbody|tr|t[hd])';
      return walk(body, false).replace(new RegExp(`\\s*(</?${block}>)\\s*`, 'g'), '$1').replaceAll('\n</code>', '</code>').replace(/\s*<br><\/br>\s*/g, '<br>');
    };
    return pairs.map(([got, want, n, md]) => [normal(got as string), normal(want as string), n, md]).filter(([a, b]) => a !== b);
  }, examples.map((t, i) => [outputs[i]!, t.html, t.number, t.markdown] as const));
  // Raw HTML is shown as text and addresses are checked, so those examples differ on purpose.
  // 608, 611 and 612 have bare addresses, which GitHub's Markdown links.
  const unexpected = wrong.filter(([, , n]) => !/<[a-z!?/]/i.test(examples[(n as number) - 1]!.markdown) && ![608, 611, 612].includes(n as number));
  test.info().annotations.push({ type: 'differ on purpose', description: String(wrong.length) });
  expect(unexpected).toEqual([]);
});

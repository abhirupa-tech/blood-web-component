# blood-web-component

Web components that show what AI agents write: streamed Markdown, code changes, tool calls, approval requests, JSON and large tables.

Parsing runs in [Blood](https://github.com/anomalyco/blood), compiled to WebAssembly, and a thin TypeScript layer decides what may appear on the page. The npm package will be called `blood-wc`. It has no runtime dependencies and works with any framework.

> Status: 0.1.0 alpha, not yet on npm.

## Use it

```html
<script type="module">
  import 'blood-wc/markdown';

  const reply = document.querySelector('blood-markdown');
  for await (const chunk of streamFromYourAgent()) reply.append(chunk);
  reply.finish();
</script>

<blood-markdown></blood-markdown>
```

| Element | Shows | Engine |
| --- | --- | --- |
| `<blood-markdown>` | A reply, whole or streamed | Blood |
| `<blood-sources>` | The sources behind a reply | TypeScript |
| `<blood-diff>` | What changed between two texts | Blood |
| `<blood-table>` | CSV you can sort, filter and scroll | Blood |
| `<blood-reasoning>` | An agent’s reasoning, closed at first | Blood |
| `<blood-json>` | JSON as a tree | TypeScript |
| `<blood-tool-call>` | A tool call’s inputs, status and result | TypeScript |
| `<blood-request>` | Approvals and questions | TypeScript |

`blood-wc/ag-ui` connects [AG-UI](https://docs.ag-ui.com) events to the elements. `blood-wc/a2ui` lets agents choose components through [A2UI](https://a2ui.org).

## Theming

The elements use your page's font and follow its light or dark mode, through the CSS [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme) property. The default look is neutral. Set variables on `:root` or any parent to change it:

```css
:root {
  color-scheme: light dark;   /* follow the reader's system; or just `light` or `dark` */
  --blood-accent: #4f5bd5;    /* links, focus and selection, plus a light tint on cards */
  --blood-radius: 12px;       /* 16px by default; 0 makes everything square */
  --blood-space: .85em;       /* inner spacing, 1em by default */
}
```

- The accent's lightness is limited in each mode, so text stays readable whatever colour you choose.
- To set colours yourself, use `--blood-background` with `--blood-text`, and `--blood-surface`, `--blood-border`, `--blood-muted`, `--blood-danger` and `--blood-shadow`. Check the contrast of your own colours.
- For anything else, style a named part, such as `blood-tool-call::part(status)`.

Storybook has a theme builder that writes this CSS for you.

## How fast it is

| | `<blood-markdown>` | Streamdown | marked + DOMPurify |
| --- | ---: | ---: | ---: |
| Show 4 KB | 2.4 ms | 12.1 ms | 2.9 ms |
| Show 100 KB | 32 ms | 224 ms | 46 ms |
| Streaming, 4× slower CPU | 59 updates/s | 35 updates/s | 25 updates/s |
| Download | 101 KB | 186 KB | 31 KB |

Measured in Chromium on one shared cloud machine; run `npm run bench` on yours. Plain JavaScript stays the better choice for short, finished text, because it downloads a third as much. [How we measure](bench/README.md)

## How it stays safe

- Blood never returns HTML. It returns numbered instructions, and TypeScript only creates elements from a fixed list without scripts, frames, forms or styles.
- HTML in agent output is shown as text.
- Images are blocked until your app allows their host, because loading one can leak data.
- Links show their real host, and invisible characters are shown as labels.
- Approval requests show the exact inputs, apart from what the agent says about them. Your server must still check every answer.

It works under a strict Content Security Policy, which needs `'wasm-unsafe-eval'` in `script-src`.

## Work on it

You need Node.js 22.18 or later. The first build downloads the pinned Blood compiler and checks its hash.

```bash
npm install
npm run build
npm test
npm run storybook
```

`npm run size` checks download budgets, `npm run test:blood` runs the Blood tests, and `npm run bench` runs the comparison. Stories use the built files in `dist`, so run `npm run build:js` after changing `src`.

| Folder | Holds |
| --- | --- |
| `core/` | Blood modules: Markdown, diff and table |
| `src/` | The elements; `src/shell/` holds the page builder and address rules |
| `test/` | Browser tests |
| `stories/` | Storybook pages |
| `bench/` | Speed comparisons |

## Licence

MIT

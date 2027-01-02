# agentry-ui

Web components that show what AI agents write: streamed Markdown, code changes, tool calls, approval requests, JSON and large tables.

Parsing runs in [Blood](https://github.com/anomalyco/blood), compiled to WebAssembly, and a thin TypeScript layer decides what may appear on the page. The npm package will be called `agentry-ui`. It has no runtime dependencies and works with any framework.

> Status: 0.1.0 alpha, not yet on npm.

## Use it

```html
<script type="module">
  import 'agentry-ui/markdown';

  const reply = document.querySelector('agentry-markdown');
  for await (const chunk of streamFromYourAgent()) reply.append(chunk);
  reply.finish();
</script>

<agentry-markdown></agentry-markdown>
```

| Element | Shows | Engine |
| --- | --- | --- |
| `<agentry-markdown>` | A reply, whole or streamed | Blood |
| `<agentry-sources>` | The sources behind a reply | TypeScript |
| `<agentry-diff>` | What changed between two texts | Blood |
| `<agentry-table>` | CSV you can sort, filter and scroll | Blood |
| `<agentry-reasoning>` | An agent’s reasoning, closed at first | Blood |
| `<agentry-json>` | JSON as a tree | TypeScript |
| `<agentry-tool-call>` | A tool call’s inputs, status and result | TypeScript |
| `<agentry-request>` | Approvals and questions | TypeScript |
| `<agentry-message>` | One message, from the person or the agent | TypeScript |
| `<agentry-composer>` | A chat input with files, commands, Send and Stop | TypeScript |
| `<agentry-menu>` | The input’s plus menu. Your app chooses every line | TypeScript |
| `<agentry-thread>` | A conversation that follows new text | TypeScript |
| `<agentry-suggestions>` | Prompts to start from | TypeScript |
| `<agentry-plan>` | The agent’s steps, ticked off as it works | TypeScript |
| `<agentry-chat>` | All of these as one chat | TypeScript |

`agentry-ui/ag-ui` connects [AG-UI](https://docs.ag-ui.com) events to the elements. `agentry-ui/a2ui` lets agents choose components through [A2UI](https://a2ui.org).

## Theming

The elements use your page's font and follow its light or dark mode, through the CSS [`color-scheme`](https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme) property. The default look is neutral. Set variables on `:root` or any parent to change it:

```css
:root {
  color-scheme: light dark;   /* follow the reader's system; or just `light` or `dark` */
  --agentry-accent: #2563eb;    /* main button, links, focus and selection */
  --agentry-radius: 8px;        /* 16px by default; 0 makes everything square */
  --agentry-space: .85em;       /* inner spacing, 1em by default */
}
```

- The accent's lightness is limited in each mode, so text stays readable whatever colour you choose.
- To set colours yourself, use `--agentry-background` with `--agentry-text`, and `--agentry-surface`, `--agentry-border`, `--agentry-muted`, `--agentry-danger` and `--agentry-shadow`. Check the contrast of your own colours.
- Messages and pills have variables of their own:

  | Variable | Changes |
  | --- | --- |
  | `--agentry-agent-background`, `--agentry-agent-text` | The agent’s messages, in a light tint of the accent by default |
  | `--agentry-agent-padding` | The space around them. `0` with a `transparent` background shows them flat on the page |
  | `--agentry-user-background`, `--agentry-user-text` | The person’s messages |
  | `--agentry-suggestion-background`, `-text`, `-border`, `-radius` | Suggestions and reply pills |

- For anything else, style a named part, such as `agentry-tool-call::part(status)`.

Storybook has a theme builder that writes this CSS for you.

## How fast it is

| | `<agentry-markdown>` | Streamdown | marked + DOMPurify |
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
| `site/` | The website: landing page, component pages, the live test and the 3D "Under the hood" view |

To work on the website, run `npm run site:install` once, then `npm run site`, and open `http://localhost:4173/site-dist/index.html` while `node test/server.mjs` runs. The live test's other chats are installed inside `site/race/`, so the library keeps no dependencies.

## Licence

MIT

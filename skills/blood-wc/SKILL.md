---
name: blood-wc
description: Use when showing AI agent output in a web page with blood-wc elements, such as streamed Markdown, citations, diffs, tool calls, approval requests, JSON or large CSV tables, or when connecting AG-UI or A2UI to them.
---

# Using blood-wc

Every element takes data through JavaScript properties, never HTML attributes. Import only what you use. Each example below runs in this package's tests.

## Stream a reply

```js example
import 'blood-wc/markdown';

const reply = document.createElement('blood-markdown');
document.body.append(reply);
for (const chunk of ['Hello **wor', 'ld**']) reply.append(chunk);
reply.finish();
```

If the connection drops, set `reply.incomplete = true`. Don't rebuild the element for each chunk.

## Citations

```js example
import 'blood-wc/markdown';
import 'blood-wc/sources';

const sources = [{ id: '1', title: 'Handbook', url: 'https://example.com/handbook' }];
const text = document.createElement('blood-markdown');
const list = document.createElement('blood-sources');
text.sources = list.sources = sources;
text.value = 'You have 30 days [1].';
text.addEventListener('blood-cite', (e) => list.show(e.detail.id));
document.body.append(text, list);
```

Take `sources` from your search results, not from the agent's text.

## Show a change

```js example
import 'blood-wc/diff';

const diff = document.createElement('blood-diff');
diff.oldText = 'retries: 1\n';
diff.newText = 'retries: 3\n';
document.body.append(diff);
```

## Ask for approval

```js example
import 'blood-wc/request';

const request = document.createElement('blood-request');
// Set the calls first, so readers see the exact inputs.
request.toolCalls = [{ id: 't1', name: 'send_email', args: { to: 'a@example.com' } }];
request.requests = [{
  id: 'r1', reason: 'tool_call', toolCallId: 't1',
  responseSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] },
}];
request.addEventListener('blood-response', (e) => console.log(e.detail.resume));
document.body.append(request);
```

Send `resume` to your server and check it there again.

## Large tables

```js example
import 'blood-wc/table';

const table = document.createElement('blood-table');
document.body.append(table);
await table.loadCsv('City,Orders\nOslo,12\nDelhi,30');
table.sort = { column: 1, descending: true };
```

## AG-UI events

```js example
import 'blood-wc/markdown';
import 'blood-wc/tool-call';
import { createAgUiAdapter } from 'blood-wc/ag-ui';

const add = (tag) => document.body.appendChild(document.createElement(tag));
const adapter = createAgUiAdapter({
  message: () => add('blood-markdown'),
  toolCall: () => add('blood-tool-call'),
});
adapter.handle({ type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', role: 'assistant', delta: 'Hi' });
adapter.handle({ type: 'RUN_FINISHED', threadId: 't', runId: 'r' });
```

## Safety rules

- `urlPolicy`, `sources` and `src` decide what is trusted. Never fill them from agent output.
- Images stay blocked until you allow their host: `reply.urlPolicy = { images: ['cdn.example.com'] }`.
- A strict Content Security Policy needs `'wasm-unsafe-eval'` in `script-src`.

## Theming

Elements follow the page's `color-scheme`. If the app has its own dark mode switch, set `color-scheme: dark` along with it, or the elements stay light. Set `--blood-accent`, `--blood-radius` and `--blood-space` on `:root` or a parent. If you set `--blood-background`, set `--blood-text` too.

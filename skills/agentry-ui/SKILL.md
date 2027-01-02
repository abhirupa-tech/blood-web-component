---
name: agentry-ui
description: Use when showing AI agent output in a web page with agentry-ui elements, such as streamed Markdown, citations, diffs, tool calls, approval requests, JSON or large CSV tables, or when connecting AG-UI or A2UI to them.
---

# Using agentry-ui

Every element takes data through JavaScript properties, never HTML attributes. Import only what you use. Each example below runs in this package's tests.

## Stream a reply

```js example
import 'agentry-ui/markdown';

const reply = document.createElement('agentry-markdown');
document.body.append(reply);
for (const chunk of ['Hello **wor', 'ld**']) reply.append(chunk);
reply.finish();
```

Markdown that is still unfinished, such as `**wor`, stays hidden until the rest arrives or `finish()` is called, so always call `finish()`. If the connection drops, call it and set `reply.incomplete = true`. Don't rebuild the element for each chunk.

## Citations

```js example
import 'agentry-ui/markdown';
import 'agentry-ui/sources';

const sources = [{ id: '1', title: 'Handbook', url: 'https://example.com/handbook' }];
const text = document.createElement('agentry-markdown');
const list = document.createElement('agentry-sources');
text.sources = list.sources = sources;
text.value = 'You have 30 days [1].';
text.addEventListener('agentry-cite', (e) => list.show(e.detail.id));
document.body.append(text, list);
```

Take `sources` from your search results, not from the agent's text.

## Show a change

```js example
import 'agentry-ui/diff';

const diff = document.createElement('agentry-diff');
diff.oldText = 'retries: 1\n';
diff.newText = 'retries: 3\n';
document.body.append(diff);
```

## Ask for approval

```js example
import 'agentry-ui/request';

const request = document.createElement('agentry-request');
// Set the calls first, so readers see the exact inputs.
request.toolCalls = [{ id: 't1', name: 'send_email', args: { to: 'a@example.com' } }];
request.requests = [{
  id: 'r1', reason: 'tool_call', toolCallId: 't1',
  responseSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] },
}];
request.addEventListener('agentry-response', (e) => console.log(e.detail.resume));
document.body.append(request);
```

Send `resume` to your server and check it there again.

## A whole chat

`<agentry-chat>` is the thread, messages and chat input in one tag. Your app keeps the connection to the agent: it sends what `agentry-send` holds, and passes the agent's AG-UI events to `handle(event)`.

```js example
import 'agentry-ui/chat';

const chat = document.createElement('agentry-chat');
chat.style.height = '60vh';
chat.suggestions = ['Where is my order?'];
document.body.append(chat);
chat.addEventListener('agentry-send', (event) => {
  // Send event.detail.text to your agent, then pass on each event it sends back:
  chat.handle({ type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', role: 'assistant', delta: 'Hi' });
});
```

Cancel the run on `agentry-stop`, and continue it with `event.detail.resume` on `agentry-response`. To show your own element for a tool's result, set `chat.tools = { get_weather: 'weather-card' }`.

### Reply pills

`replies` shows up to four short answers under the latest message. A tap sends one at once, as an ordinary `agentry-send`. `suggestions` only fill the chat input.

```js example
import 'agentry-ui/chat';

const chat = document.createElement('agentry-chat');
chat.style.height = '60vh';
document.body.append(chat);
chat.add('agent', 'Order 1042 can be returned until 20 January. Shall I start the return?');
chat.replies = ['Yes', 'Wait', 'What does it cost?'];
```

- Set them after the message they answer, for example after `RUN_FINISHED`. The next message removes them.
- To fit them to the conversation, have your server ask a model for short replies. Check the list before you set it: a tap sends the text in the person's name.
- Never use them to approve an action. Use `<agentry-request>`.

### Build the chat yourself

`<agentry-composer>` never sends anything itself. Your app does, when it hears `agentry-send`.

```js example
import 'agentry-ui/thread';
import 'agentry-ui/message';
import 'agentry-ui/composer';
import 'agentry-ui/markdown';

const thread = document.createElement('agentry-thread');
thread.style.height = '60vh';
const composer = document.createElement('agentry-composer');
document.body.append(thread, composer);

const say = (from, ...content) => {
  const message = document.createElement('agentry-message');
  message.from = from;
  message.append(...content);
  thread.append(message);
  return message;
};
composer.addEventListener('agentry-send', (event) => {
  say('user', event.detail.text);
  thread.scrollToLatest();
  const reply = document.createElement('agentry-markdown');
  const message = say('agent', reply);
  message.working = composer.working = true;
  // Stream your agent's reply into `reply`, then:
  reply.append('Hello!');
  reply.finish();
  message.working = composer.working = false;
});
```

Listen for `agentry-stop` to cancel the run. Set `composer.attach = true` only if your app handles `event.detail.files`, and check files again on the server.

### The plus menu and slash commands

You choose every line of the menu, and you provide the commands. `<agentry-chat>` and `<agentry-composer>` take the same properties.

```js example
import 'agentry-ui/composer';

const input = document.createElement('agentry-composer');
input.menu = [
  { id: 'files', label: 'Upload a receipt', icon: 'files' }, // or just 'files', for the usual words
  'commands',
  { id: 'photo', label: 'Take a photo', icon: 'camera' },
  { id: 'copy', label: 'Email me a copy', checked: false }, // `checked` makes it a switch
];
input.commands = [{ name: 'refund', text: 'Refund an order' }];
// Your own lines do nothing until your app acts on them here. 'files' and 'commands' work by themselves.
input.addEventListener('agentry-pick', (event) => console.log(event.detail.id, event.detail.checked));
// "/refund 1042" arrives as text, with command: 'refund'.
input.addEventListener('agentry-send', (event) => console.log(event.detail.command, event.detail.text));
document.body.append(input);
```

Commands can come from your code, your agent's settings, or the prompts of an MCP server. Without `menu` there is no menu, and nothing is in it that you didn't put there. Set `menu` again whenever the lines should change. `<agentry-menu>` from `agentry-ui/menu` is the same menu by itself: set `items`, and listen for `agentry-pick`.

## Steps and suggestions

```js example
import 'agentry-ui/plan';
import 'agentry-ui/suggestions';

const plan = document.createElement('agentry-plan');
plan.steps = [{ label: 'Find the order', status: 'done' }, { label: 'Send the refund', status: 'running', note: 'Waiting for the bank' }];
const suggestions = document.createElement('agentry-suggestions');
suggestions.suggestions = ['Where is my order?'];
suggestions.addEventListener('agentry-suggest', (event) => console.log(event.detail.text));
document.body.append(plan, suggestions);
```

## Large tables

```js example
import 'agentry-ui/table';

const table = document.createElement('agentry-table');
document.body.append(table);
await table.loadCsv('City,Orders\nOslo,12\nDelhi,30');
table.sort = { column: 1, descending: true };
```

## AG-UI events

```js example
import 'agentry-ui/markdown';
import 'agentry-ui/tool-call';
import { createAgUiAdapter } from 'agentry-ui/ag-ui';

const add = (tag) => document.body.appendChild(document.createElement(tag));
const adapter = createAgUiAdapter({
  message: () => add('agentry-markdown'),
  toolCall: () => add('agentry-tool-call'),
});
adapter.handle({ type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', role: 'assistant', delta: 'Hi' });
adapter.handle({ type: 'RUN_FINISHED', threadId: 't', runId: 'r' });
```

## Safety rules

- `urlPolicy`, `sources` and `src` decide what is trusted. Never fill them from agent output.
- Images stay blocked until you allow their host: `reply.urlPolicy = { images: ['cdn.example.com'] }`.
- A strict Content Security Policy needs `'wasm-unsafe-eval'` in `script-src`.

## Theming

Elements follow the page's `color-scheme`. If the app has its own dark mode switch, set `color-scheme: dark` along with it, or the elements stay light. Set `--agentry-accent`, `--agentry-radius` and `--agentry-space` on `:root` or a parent. If you set `--agentry-background`, set `--agentry-text` too.

Messages take `--agentry-agent-background`, `--agentry-agent-text`, `--agentry-user-background` and `--agentry-user-text`. Pills take `--agentry-suggestion-background`, `-text`, `-border` and `-radius`. For agent messages without a bubble, set `--agentry-agent-background: transparent` and `--agentry-agent-padding: 0`.

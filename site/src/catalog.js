// What each component's page shows first. Its controls and reference come from custom-elements.json.
const approval = { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] };
export const REPLY = `## Order 1042 can be refunded

The order arrived **12 days ago**, which is inside the 30-day [returns window](https://example.com/returns).

1. The customer gets €40 back on their card.
2. The money usually arrives within five days.

| Item | Paid | Refund |
| --- | ---: | ---: |
| Desk lamp | €40 | €40 |

\`\`\`js
await refund({ order: 1042, amount: 40 });
\`\`\``;

/** Lines the menu examples offer. Apps write their own. */
const LINES = [
  { id: 'photo', label: 'Take a photo', icon: 'camera' },
  { id: 'order', label: 'Add an order', note: 'Pick one from your shop', icon: 'search' },
  { id: 'web', label: 'Search the web', icon: 'globe', checked: true },
  { id: 'reply', label: 'Saved replies', icon: 'text' },
  { id: 'plugins', label: 'Plugins', icon: 'plugin', hint: 'Soon', disabled: true },
];
const COMMANDS = [{ name: 'refund', text: 'Refund an order' }, { name: 'track', text: 'Find a parcel' }, { name: 'summary', text: 'Sum up this conversation' }];
const FILES = { id: 'files', label: 'Add files or photos', icon: 'files' };

/**
 * A tool call in each state: its result, and what an app could show under it. `says` is the agent's Markdown, `pills` are replies.
 * A pill answers a question or picks a way on. It never approves the call: that takes `<agentry-request>`.
 */
export const CALL_STATES = {
  running: { result: null },
  waiting: { result: null, says: '**Which Ana do you mean?** Two customers have that name, so I need to know whose orders to search.', pills: ['Ana Silva', 'Ana Costa', 'Search both'] },
  done: { result: 'Found 2 orders.', says: 'Ana has **2 open orders**: 1042, a desk lamp, and 1038, an oak shelf. Which one is this about?', pills: ['Order 1042', 'Order 1038', 'Both'] },
  failed: { result: 'The order service did not answer within 30 seconds.', says: 'I couldn’t search the orders, because **the order service didn’t answer**. Nothing was changed.\n\nThere are two ways around it:\n\n- **Try again** in a minute.\n- **Give me the order number**, and I’ll open that order directly.', pills: ['Try again', 'I have the order number', 'Talk to a person'] },
};

/**
 * `states` holds, for each status, the example's result and what an app could show under it.
 * `lines` offers a switch for each line a menu property can hold.
 * `props` is the example, `children` its content, `on` what an app listens for, `keys` how it works by keyboard.
 * `stream` names the text property that Replay sends in pieces.
 */
export const COMPONENTS = [
  { group: 'Conversation', name: 'chat', title: 'Chat', wip: true, text: 'A complete conversation in one tag. Your app keeps the connection to the agent.', tall: true,
    props: { placeholder: 'Ask about an order', attach: true, menu: ['files', 'commands', LINES[2], LINES[4]], commands: COMMANDS, suggestions: ['Refund order 1042', 'Where is my order?'], replies: ['Yes', 'Wait', 'What does it cost?'] }, lines: { menu: ['files', 'commands', ...LINES] },
    on: { 'agentry-send': 'sendToAgent(event.detail.text)' }, keys: 'Enter sends, and Shift+Enter adds a line. Stop can be reached with Tab.' },
  { group: 'Conversation', name: 'thread', title: 'Thread', text: 'Follows new text while you read along, and stays put when you scroll up.', tall: true, props: { label: 'Order 1042' },
    children: [['agentry-message', { from: 'user' }, 'Can I still return order 1042?'], ['agentry-message', {}, 'Yes. It arrived 12 days ago, and returns are open for 30 days.'], ['agentry-message', { from: 'user' }, 'How long does the refund take?'], ['agentry-message', {}, 'Usually 3 to 5 days after we get the lamp back.'], ['agentry-message', { from: 'user' }, 'Do I need the original box?'], ['agentry-message', {}, 'No. Any sturdy box works. Put the receipt inside, so we can match it to your order.']],
    keys: 'Tab to the conversation, then use the arrow keys to scroll.' },
  { group: 'Conversation', name: 'message', title: 'Message', text: 'One message, from the person or from the agent.', props: { from: 'user', working: false }, children: ['Refund order 1042, please'], keys: 'Nothing to operate. Screen readers hear who wrote it.' },
  { group: 'Conversation', name: 'composer', title: 'Chat input', text: 'Where people write, attach files, send and stop.', props: { placeholder: 'Ask about an order', attach: true, menu: ['files', 'commands', LINES[2], LINES[4]], commands: COMMANDS, working: false }, lines: { menu: ['files', 'commands', ...LINES] }, on: { 'agentry-send': 'sendToAgent(event.detail)' }, keys: 'Enter sends, and Shift+Enter adds a line. A slash lists the commands: the arrow keys move, Enter or Tab picks, Escape closes.' },
  { group: 'Conversation', name: 'menu', title: 'Input menu', text: 'The plus button and its menu. The chat input has one, and you can use it anywhere else.', props: { items: [FILES, ...LINES], open: true }, lines: { items: [FILES, ...LINES] }, on: { 'agentry-pick': 'sendToAgent(event.detail)' }, keys: 'Enter opens it, the arrow keys or a first letter move, and Escape closes.' },
  { group: 'Conversation', name: 'suggestions', title: 'Suggestions', text: 'Prompts to start from. Picking one tells your app its text, and sends nothing.', props: { suggestions: ['Refund order 1042', 'Where is my order?', 'Change the address', 'Talk to a person'] }, on: { 'agentry-suggest': 'fillChatInput(event.detail.text)' }, keys: 'Tab to a prompt, then Enter.' },
  { group: 'Agent work', name: 'tool-call', title: 'Tool call', text: 'Shows which tool the agent used, what it sent and what came back. It never runs the tool.', props: { name: 'search_orders', status: 'done', open: true, args: { status: 'open', limit: 5 }, result: CALL_STATES.done.result }, states: CALL_STATES, keys: 'Tab to the arrow, then Enter or Space opens the details.' },
  { group: 'Agent work', name: 'request', title: 'Approval', text: 'Asks a person before the agent acts. The full details are shown, and no answer is preselected.',
    props: { toolCalls: [{ id: 't1', name: 'send_refund', args: { order: 1042, amount: '40.00 EUR', to: 'Original card' } }], requests: [{ id: 'r1', reason: 'tool_call', toolCallId: 't1', message: 'Order 1042 is within the returns window.', responseSchema: approval }] },
    on: { 'agentry-response': 'sendToAgent(event.detail.resume)' }, keys: 'Tab to an answer, then Enter. Nothing is approved by Enter alone.' },
  { group: 'Agent work', name: 'plan', title: 'Plan', text: 'The agent’s steps, ticked off as it works.', props: { steps: [{ label: 'Find the order', status: 'done', note: 'Order 1042' }, { label: 'Ask for approval', status: 'running', note: 'Waiting for you' }, { label: 'Send the refund' }] }, keys: 'Nothing to operate. Screen readers hear when a step finishes.' },
  { group: 'Agent work', name: 'reasoning', title: 'Reasoning', text: 'What the agent thought, folded away until someone wants it.', props: { value: 'The order is **12 days old**, and returns are open for 30. The customer paid by card, so the money goes back there.', duration: 12, open: true }, stream: 'value', keys: 'Tab to the label, then Enter or Space opens it.' },
  { group: 'Content', name: 'markdown', title: 'Markdown', text: 'Shows the agent’s reply while it streams in, and stays smooth when replies get long.', props: { value: REPLY }, stream: 'value', keys: 'Tab moves through the links. The full address shows on focus.' },
  { group: 'Content', name: 'diff', title: 'Code diff', text: 'Shows what changed between two versions, line by line and word by word.', props: { oldText: 'client: orders\nretries: 1\ntimeout: 30\nregion: eu\n', newText: 'client: orders\nretries: 3\ntimeout: 60\nregion: eu\n', mode: 'unified' }, keys: 'Tab opens the unchanged lines that are folded away.' },
  { group: 'Content', name: 'sources', title: 'Sources', text: 'Where the claims come from, each with its real website.', props: { sources: [{ id: '1', title: 'Returns policy', url: 'https://example.com/returns' }, { id: '2', title: 'Order 1042', url: 'https://shop.example.com/orders/1042' }] }, keys: 'Tab to a source, then Enter opens it.' },
  { group: 'Content', name: 'json', title: 'JSON', text: 'Data as a tree that opens and closes.', props: { value: { order: { id: 1042, paid: 40, card: true }, returns: { days: 30, until: '2027-01-20' } } }, keys: 'Tab to a branch, then Enter opens it.' },
  { group: 'Content', name: 'table', title: 'Table', text: 'Sorts and filters up to 100,000 rows, and stays smooth.', props: { src: 'orders.csv', filter: '', sort: { column: 3, descending: true } }, keys: 'Tab to the table, then the arrow keys move between cells.' },
];

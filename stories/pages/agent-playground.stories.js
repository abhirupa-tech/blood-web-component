import { A2uiLitElement } from '@a2ui/lit';
import { Catalog, MessageProcessor } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { z } from 'zod';
import { createAgUiAdapter } from '../../dist/index.js';
import { CATALOG_ID, createLitCatalog } from '../../dist/a2ui.js';
import { el } from '../dom.js';

export default { title: 'Agent playground', parameters: { controls: { disable: true } }, tags: ['!autodocs'] };

const lines = (events) => events.map((e) => JSON.stringify(e)).join('\n');
function parse(text, error) {
  error.textContent = '';
  try { return text.split('\n').filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`Line ${i + 1} isn’t valid JSON.`); } }); }
  catch (e) { error.textContent = e.message; return null; }
}

const run = { threadId: 'demo', runId: 'run-1' };
const words = (messageId, type, text) => text.match(/\S+\s*/g).map((delta) => ({ type, messageId, delta }));
const EVENTS = [
  { type: 'RUN_STARTED', ...run },
  { type: 'REASONING_MESSAGE_START', messageId: 'r1', role: 'reasoning' },
  ...words('r1', 'REASONING_MESSAGE_CONTENT', 'The order is 12 days old, so it can be refunded.'),
  { type: 'REASONING_MESSAGE_END', messageId: 'r1' },
  { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
  ...words('m1', 'TEXT_MESSAGE_CONTENT', 'Order **1042** qualifies for a refund. I need your approval before I send the money.'),
  { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
  { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'refund_order', parentMessageId: 'm1' },
  { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"order":1042,' },
  { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '"amount":40.50}' },
  { type: 'TOOL_CALL_END', toolCallId: 't1' },
  { type: 'RUN_FINISHED', ...run, outcome: { type: 'interrupt', interrupts: [{ id: 'i1', reason: 'tool_call', toolCallId: 't1', message: 'Refund this order?', responseSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] } }] } },
];

/** Replays AG-UI events into the elements, including a pause for approval. */
export const AgUiReplay = {
  name: 'AG-UI replay',
  render: () => {
    const chat = el('div', { className: 'panel' }), error = el('p', { role: 'alert' }), sent = el('p', { role: 'status' });
    const input = el('textarea', { spellcheck: false, value: lines(EVENTS) });
    let turn = 0;
    const play = async () => {
      const events = parse(input.value, error), mine = ++turn;
      if (!events) return;
      chat.replaceChildren();
      sent.textContent = '';
      const add = (tag) => { const node = el(tag); chat.append(node); return node; };
      const adapter = createAgUiAdapter({
        message: () => add('agentry-markdown'),
        reasoning: () => add('agentry-reasoning'),
        toolCall: () => add('agentry-tool-call'),
        request: () => {
          const r = add('agentry-request');
          r.addEventListener('agentry-response', async (e) => {
            sent.textContent = `Sent back to the agent as resume: ${JSON.stringify(e.detail.resume)}`;
            const yes = e.detail.resume[0]?.payload?.approved;
            const next = { threadId: run.threadId, runId: 'run-2' };
            // A pretend agent, so the example has an ending.
            for (const event of [
              { type: 'RUN_STARTED', ...next },
              { type: 'TOOL_CALL_RESULT', messageId: 'x', toolCallId: 't1', content: yes ? 'Refunded.' : 'Not run: the user said no.' },
              { type: 'TEXT_MESSAGE_CHUNK', messageId: 'm2', role: 'assistant', delta: yes ? 'Done. The refund arrives in **3 to 5 days**.' : 'Understood. Nothing was refunded.' },
              { type: 'RUN_FINISHED', ...next, outcome: { type: 'success' } },
            ]) adapter.handle(event);
          });
          return r;
        },
      });
      for (const event of events) {
        if (mine !== turn) return;
        try { adapter.handle(event); } catch (e) { error.textContent = `This event could not be handled: ${e.message}`; return; }
        await new Promise((r) => setTimeout(r, 40));
      }
    };
    void play();
    return el('div', { className: 'lab' },
      el('h1', {}, 'AG-UI replay'),
      el('p', {}, 'Each line is one AG-UI event. Change them and replay. No model or key is involved, and nothing is uploaded.'),
      el('div', { className: 'columns' },
        el('div', { className: 'panel' }, el('label', {}, 'Events', input), el('button', { type: 'button', onclick: play }, 'Replay'), error),
        el('div', {}, chat, sent)));
  },
};

const MESSAGES = [
  { version: '1.0', createSurface: { surfaceId: 'demo', catalogId: CATALOG_ID, dataModel: { reply: 'Your agent picked these **components** itself.', csv: 'Month,Orders\nJan,120\nFeb,180\nMar,96' } } },
  { version: '1.0', updateComponents: { surfaceId: 'demo', components: [{ id: 'root', component: 'AgentryMarkdown', value: { '@path': '/reply' } }] } },
];
const EXAMPLES = {
  Markdown: MESSAGES,
  Table: [MESSAGES[0], { version: '1.0', updateComponents: { surfaceId: 'demo', components: [{ id: 'root', component: 'AgentryTable', csv: { '@path': '/csv' } }] } }],
  Diff: [MESSAGES[0], { version: '1.0', updateComponents: { surfaceId: 'demo', components: [{ id: 'root', component: 'AgentryDiff', oldText: 'retries: 1\n', newText: 'retries: 3\n' }] } }],
};

/** Sends A2UI messages to A2UI's own Lit renderer, using this library's catalog. */
export const A2uiMessages = {
  name: 'A2UI messages',
  render: () => {
    const output = el('div', { className: 'panel' }), error = el('p', { role: 'alert' });
    const input = el('textarea', { spellcheck: false });
    const catalog = createLitCatalog({ A2uiLitElement, Catalog, CommonSchemas, z });
    const send = () => {
      const messages = parse(input.value, error);
      if (!messages) return;
      output.replaceChildren();
      try {
        const processor = new MessageProcessor([catalog]);
        processor.processMessages(messages);
        for (const surface of processor.model.surfacesMap.values()) output.append(el('a2ui-surface', { surface }));
      } catch (e) { error.textContent = `A2UI refused these messages: ${e.message}`; }
    };
    const pick = el('select', { onchange: () => { input.value = lines(EXAMPLES[pick.value]); send(); } }, ...Object.keys(EXAMPLES).map((k) => el('option', { value: k }, k)));
    input.value = lines(MESSAGES);
    send();
    return el('div', { className: 'lab' },
      el('h1', {}, 'A2UI messages'),
      el('p', {}, 'With A2UI, an agent chooses components from a catalog. It can fill in content, but it can’t change what links and images are allowed.'),
      el('div', { className: 'columns' },
        el('div', { className: 'panel' }, el('label', {}, 'Example', pick), el('label', {}, 'Messages', input), el('button', { type: 'button', onclick: send }, 'Send'), error),
        output));
  },
};

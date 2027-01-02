/** Creates an element. Properties are set as properties, other names as attributes, and text is always text. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node && !k.includes('-')) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}
/** A description with its `code` shown as code. */
export const prose = (text) => text.split('`').map((t, i) => (i % 2 ? el('code', {}, t) : t));
/** What an app could show under a component, greyed out. `inert` keeps it out of reach of clicks, Tab and screen readers. Null when there is nothing to show. */
export const around = ({ says, pills } = {}) => (says ? el('div', { className: 'around' },
  el('p', {}, 'Greyed out: not part of this component. Your app can show what comes next here.'),
  el('div', { inert: true }, el('agentry-markdown', { value: says }), el('agentry-suggestions', { suggestions: pills }))) : null);
export const $ = (selector, from = document) => from.querySelector(selector);
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Keeps one answer at a time: a newer call makes the older one stop. */
export function latest() { let now = 0; return () => { const mine = ++now; return () => mine === now; }; }
/** Sends text in small pieces, like a model does. */
export async function type(target, text, still, pace = 4) {
  if (calm()) { target.append(text); target.finish(); return; }
  for (let i = 0; i < text.length && still(); i += pace) { target.append(text.slice(i, i + pace)); await pause(24); }
  if (still()) target.finish();
}
/** A pretend agent: answers through the same events a real one would send. */
export async function pretend(chat, still) {
  const send = (e) => still() && chat.handle(e), run = { threadId: 't', runId: crypto.randomUUID() }, id = crypto.randomUUID();
  send({ type: 'RUN_STARTED', ...run });
  await pause(500);
  send({ type: 'TOOL_CALL_START', toolCallId: id, toolCallName: 'search_orders' });
  send({ type: 'TOOL_CALL_ARGS', toolCallId: id, delta: '{"order": 1042}' });
  send({ type: 'TOOL_CALL_END', toolCallId: id });
  await pause(700);
  send({ type: 'TOOL_CALL_RESULT', toolCallId: id, messageId: id, content: 'Delivered 12 days ago.' });
  for (const word of 'Order **1042** arrived 12 days ago, so it can still be refunded. This is a pretend agent, so it always says this. The layout is real.'.match(/\S+\s*/g)) {
    if (!still()) return;
    send({ type: 'TEXT_MESSAGE_CHUNK', messageId: `m${id}`, role: 'assistant', delta: word });
    await pause(calm() ? 0 : 45);
  }
  send({ type: 'RUN_FINISHED', ...run });
}

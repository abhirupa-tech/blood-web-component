import { createElement as h, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { Streamdown } from 'streamdown/core';
import { lane } from './lane.js';

// Streamdown draws the reply. The simple chat around it is ours, because it doesn't include one.
await lane(async (host) => {
  let state = { question: '', text: '', streaming: false };
  const hear = new Set();
  const set = (next) => { state = { ...state, ...next }; for (const f of hear) f(); };
  const subscribe = (f) => { hear.add(f); return () => hear.delete(f); };
  const Chat = () => {
    const { question, text, streaming } = useSyncExternalStore(subscribe, () => state);
    return question ? h('div', { className: 'plain' }, h('p', { className: 'you' }, question), h(Streamdown, { mode: streaming ? 'streaming' : 'static', isAnimating: streaming, controls: false }, text)) : null;
  };
  const content = host.appendChild(document.createElement('div'));
  createRoot(content).render(h(Chat));
  new ResizeObserver(() => { host.scrollTop = host.scrollHeight; }).observe(content); // follows the end, as the other two do
  return {
    async clear() { set({ question: '', text: '', streaming: false }); await new Promise((r) => setTimeout(r, 50)); },
    start(question) { set({ question, streaming: true }); return { add(piece) { set({ text: state.text + piece }); }, end() { set({ streaming: false }); } }; },
    text: () => host.querySelector('.plain')?.lastElementChild?.lastElementChild?.textContent ?? '',
  };
});

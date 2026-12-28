import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

export const react = (render) => async (host) => {
  let root, el, last = '';
  const draw = (text, streaming) => { last = text; flushSync(() => root.render(render(createElement, text, streaming))); };
  return {
    async ready() {},
    mount() { el = document.createElement('div'); host.append(el); root = createRoot(el); },
    show(text) { draw(text, false); },
    stream(text) { draw(text, true); },
    end() { draw(last, false); },
    unmount() { flushSync(() => root.unmount()); el.remove(); },
    headings: () => el.querySelectorAll('h2').length,
  };
};

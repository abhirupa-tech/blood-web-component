/** Creates an element with properties, attributes and children. */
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
/** A story for one element: its arguments become properties. */
export const element = (tag) => (args) => el(tag, Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)));

/** Sends text in small pieces, like a model does. Stops when the element leaves the page. */
export async function type(target, text, pace = 12) {
  for (let i = 0; i < text.length; i += pace) {
    await new Promise((r) => setTimeout(r, 30));
    if (i > pace * 3 && !target.isConnected) return;
    target.append(text.slice(i, i + pace));
  }
  target.finish();
}

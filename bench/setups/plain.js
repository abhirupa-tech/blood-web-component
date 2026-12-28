import DOMPurify from 'dompurify';
import { marked } from 'marked';

/** Plain JavaScript that keeps the finished blocks at the top and replaces only what follows. */
export async function create(host) {
  let el;
  const show = (text) => {
    const next = DOMPurify.sanitize(marked.parse(text), { RETURN_DOM_FRAGMENT: true });
    let a = el.firstChild, b = next.firstChild;
    while (a && b && a.isEqualNode(b)) { a = a.nextSibling; b = b.nextSibling; }
    while (a) { const n = a.nextSibling; a.remove(); a = n; }
    while (b) { const n = b.nextSibling; el.append(b); b = n; }
  };
  return {
    async ready() {},
    mount() { el = document.createElement('article'); el.className = 'prose'; host.append(el); },
    show, stream: show, end() {},
    unmount() { el.remove(); },
    headings: () => el.querySelectorAll('h2').length,
  };
}

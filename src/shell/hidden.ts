// Characters a reader can't see, or that change the order of what they do see. Attackers use them
// to make code look different from what it does, or to hide text meant for a model.
const HIDDEN = /[\0-\x08\x0b-\x1f\x7f-\x9f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb]|\u200d(?!\p{Extended_Pictographic})|[\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]+/gu;

const NAMES: Record<string, string> = { '\r': 'CR', '\u00ad': 'soft hyphen', '\u200b': 'zero-width space', '\u202e': 'right-to-left override', '\u2066': 'left-to-right isolate', '\u2067': 'right-to-left isolate', '\ufeff': 'byte order mark' };

export const hiddenCss = `
.hidden { display: inline-block; padding: 0 .35em; border: 1px solid; border-radius: 4px; font-size: .75em; line-height: 1.4; text-indent: 0; white-space: normal; user-select: none; color: var(--blood-danger, light-dark(#a40e26, #ff9492)); background: Canvas; }`;

/** Adds `text` to `to`, with a labelled badge in place of each hidden character. */
export function addVisible(to: Node, text: string): void {
  let from = 0;
  for (const m of text.matchAll(HIDDEN)) {
    if (m.index > from) to.appendChild(document.createTextNode(text.slice(from, m.index)));
    from = m.index + m[0].length;
    const code = m[0].codePointAt(0)!;
    const badge = document.createElement('span');
    badge.className = 'hidden';
    // Tag characters spell out invisible ASCII, so show what they say.
    badge.textContent = code >= 0xe0000
      ? `hidden text: ${[...m[0]].map((c) => { const n = c.codePointAt(0)! - 0xe0000; return n > 31 && n < 127 ? String.fromCharCode(n) : '·'; }).join('')}`
      : NAMES[m[0]] ?? `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
    to.appendChild(badge);
  }
  if (from < text.length || !text) to.appendChild(document.createTextNode(text.slice(from)));
}

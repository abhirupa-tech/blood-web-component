// Colours code without writing HTML: Prism splits it into typed pieces, and we build the page from them.
import Prism from './prism-core.js';
import 'prismjs/components/prism-markup.js';
import 'prismjs/components/prism-clike.js';
import 'prismjs/components/prism-javascript.js';
import 'prismjs/components/prism-css.js';
import 'prismjs/components/prism-jsx.js';
import 'prismjs/components/prism-rust.js';

const GRAMMAR = { html: 'markup', react: 'jsx', vue: 'markup', rust: 'rust', css: 'css' };
const TONES = { tag: 'name', function: 'name', 'class-name': 'name', macro: 'name', selector: 'name', keyword: 'word', boolean: 'value', number: 'value', string: 'text', 'attr-value': 'text', 'attr-name': 'key', property: 'key', 'literal-property': 'key', punctuation: 'mark', operator: 'mark', comment: 'note' };

export function colour(target, code, lang) {
  const out = document.createDocumentFragment();
  const walk = (t, tone) => {
    if (Array.isArray(t)) for (const x of t) walk(x, tone);
    else if (typeof t !== 'string') walk(t.content, TONES[t.type] ?? tone);
    else if (!tone) out.append(t);
    else { const s = document.createElement('span'); s.className = `c-${tone}`; s.textContent = t; out.append(s); }
  };
  walk(Prism.tokenize(code, Prism.languages[GRAMMAR[lang]]), '');
  target.replaceChildren(out);
}

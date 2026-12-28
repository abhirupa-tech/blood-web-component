import { AgentryElement, define, h } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';
import { entries, trim, type Entry } from './shell/scan.ts';

/** Longer text is not shown. */
const MAX_LENGTH = 16 * 1024 * 1024;
const MAX_DEPTH = 100;
/** Entries added at a time. */
const PAGE = 500;
/** Longer strings are cut until the reader asks for the rest. */
const MAX_STRING = 2_000;
/** Longer invalid text is cut, with a notice. */
const MAX_TEXT = 100_000;

/** A thin chevron in place of the browser's triangle. */
const chevronCss = `
summary { list-style: none; } summary::-webkit-details-marker { display: none; }
summary::before { content: ''; flex: none; display: inline-block; inline-size: .38em; block-size: .38em; margin-inline: .1em .55em; vertical-align: .14em; border: solid; border-width: 0 1px 1px 0; opacity: .7; transform: rotate(-45deg); }
:dir(rtl) > summary::before { transform: rotate(135deg); } [open] > summary::before { transform: rotate(45deg); }
@media (prefers-reduced-motion: no-preference) { summary::before { transition: transform .2s cubic-bezier(.2, 0, 0, 1); } }
`;

const css = `
${chevronCss}
:host { font-family: var(--_mono); font-size: .75em; line-height: 1.6; }
details > .items { padding-inline-start: 1.1em; margin-inline-start: .28em; border-inline-start: 1px solid var(--_line); }
.leaf { padding-inline-start: 1.05em; } .items:not(:has(> details)) > .leaf { padding-inline-start: 0; }
summary { cursor: pointer; } summary:hover { background: var(--_soft); }
.key { color: var(--agentry-key, var(--_quiet)); } .count { color: var(--_quiet); }
.string { white-space: pre-wrap; color: var(--agentry-string, inherit); }
button { padding: 0 .8em; margin-inline-start: .4em; font-family: system-ui, sans-serif; }
.source { white-space: pre-wrap; margin: 0; font: inherit; }
${hiddenCss}
`;

/** Shows JSON as a tree that opens one level at a time. Every value is shown exactly as sent. */
export class AgentryJson extends AgentryElement {
  #value: unknown = '';
  #text = '';
  #error: string | null = null;

  constructor() { super(css); }
  connectedCallback(): void { this.upgrade('value'); }

  /** JSON text, which is shown exactly, or any value that can become JSON. */
  get value(): unknown { return this.#value; }
  set value(value: unknown) { this.#value = value; this.#render(); }

  /** Why the text isn't valid JSON, or null. */
  get error(): string | null { return this.#error; }

  #render(): void {
    this.#error = null;
    try {
      this.#text = typeof this.#value === 'string' ? this.#value : JSON.stringify(this.#value) ?? '';
      if (this.#text.length > MAX_LENGTH) { this.view.replaceChildren(notice('This data is too large to show.')); return; }
      if (!this.#text.trim()) { this.view.replaceChildren(); return; }
      JSON.parse(this.#text);
    } catch (e) {
      this.#error = e instanceof Error ? e.message : 'Invalid JSON';
      const pre = h('pre', { class: 'source' });
      addVisible(pre, this.#text.slice(0, MAX_TEXT));
      this.view.replaceChildren(pre, ...(this.#text.length > MAX_TEXT ? [cut(this.#text.length - MAX_TEXT)] : []));
      return;
    }
    const [start, end] = trim(this.#text, 0, this.#text.length);
    const nested = '[{'.includes(this.#text[start]!);
    const root = this.#node({ key: null, start, end, count: nested ? count(this.#text, start) : -1 }, 0);
    this.view.replaceChildren(root);
    if (root instanceof HTMLDetailsElement) root.open = true;
  }

  #node(e: Entry, depth: number): HTMLElement {
    const text = this.#text;
    const label: Node[] = [];
    if (e.key !== null) {
      const key = h('span', { class: 'key' });
      addVisible(key, e.key);
      label.push(key, document.createTextNode(': '));
    }
    if (e.count < 1) {
      const isString = text[e.start] === '"';
      const value = h('span', isString ? { class: 'string' } : {});
      const long = e.end - e.start > MAX_STRING;
      addVisible(value, text.slice(e.start, long ? e.start + MAX_STRING : e.end));
      const row = h('div', { class: 'leaf' }, ...label, value);
      if (long) {
        const more = h('button', { type: 'button' }, `Show all ${(e.end - e.start).toLocaleString()} characters`);
        more.addEventListener('click', () => { value.replaceChildren(); addVisible(value, text.slice(e.start, e.end)); more.remove(); });
        row.append('…', more);
      }
      return row;
    }
    const list = text[e.start] === '[';
    const size = `${e.count.toLocaleString()} ${list ? (e.count === 1 ? 'item' : 'items') : e.count === 1 ? 'key' : 'keys'}`;
    const details = h('details', {}, h('summary', depth ? {} : { part: 'root' }, ...label, list ? '[ ' : '{ ', h('span', { class: 'count' }, size), list ? ' ]' : ' }'));
    let built = false;
    details.addEventListener('toggle', () => {
      if (built || !details.open) return;
      built = true;
      const items = h('div', { class: 'items', ...(depth ? {} : { part: 'entries' }) });
      if (depth >= MAX_DEPTH) items.append(notice(`Data nested deeper than ${MAX_DEPTH} levels is not shown.`));
      else this.#fill(items, entries(text, e.start), 0, depth + 1);
      details.append(items);
    });
    return details;
  }

  #fill(into: HTMLElement, list: Entry[], from: number, depth: number): void {
    const to = Math.min(from + PAGE, list.length);
    into.append(...list.slice(from, to).map((e) => this.#node(e, depth)));
    if (to === list.length) return;
    const more = h('button', { type: 'button' }, `Show ${Math.min(PAGE, list.length - to).toLocaleString()} more of ${(list.length - to).toLocaleString()}`);
    more.addEventListener('click', () => {
      more.remove();
      this.#fill(into, list, to, depth);
      const next = into.children[to] as HTMLElement | undefined;
      if (next) { next.tabIndex = -1; next.focus(); }
    });
    into.append(more);
  }
}

const count = (s: string, start: number): number => entries(s, start).length;
const notice = (text: string): HTMLElement => h('p', { class: 'notice' }, text);
const cut = (n: number): HTMLElement => notice(`${n.toLocaleString()} more characters are not shown.`);

define('agentry-json', AgentryJson);

declare global {
  interface HTMLElementTagNameMap { 'agentry-json': AgentryJson }
}

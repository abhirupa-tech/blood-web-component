import { AgentryElement, cardCss, define, h, nextFrame } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';
import { loadModule } from './shell/loader.ts';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_LINES = 50_000;
/** Rows are grouped so the browser can skip the ones off screen. */
const GROUP = 100;
/** How long to work before letting the page respond. */
const SLICE_MS = 8;

const EQUAL = 0, DELETE = 1, INSERT = 2, GAP = 3, NO_NEWLINE = 256;
const HEADER = 6;

export interface DiffStats { added: number; deleted: number }
interface Row { kind: number; ended: boolean; a: number; b: number; text: string; marks: Uint32Array }

const css = `
${cardCss}
:host { --_add: var(--agentry-add, light-dark(#effaf1, #14251a)); --_add-word: var(--agentry-add-word, light-dark(#c3edcb, #215c35));
  --_del: var(--agentry-delete, light-dark(#fef3f2, #2f191b)); --_del-word: var(--agentry-delete-word, light-dark(#fbd3cf, #77292e));
  font-family: var(--_mono); font-size: .75em; line-height: 1.6; }
.summary { padding: calc(var(--_space) * .8) calc(var(--_space) * 1.2); font: 1.05em/1.5 system-ui, sans-serif; color: var(--_quiet); }
[role=table]:not(:empty) { padding-block-end: .6em; }
.group:not(:only-child) { content-visibility: auto; contain-intrinsic-size: auto 150em; }
.row { display: grid; grid-template-columns: var(--_digits) var(--_digits) minmax(0, 1fr); }
.split .row { grid-template-columns: var(--_digits) minmax(0, 1fr) var(--_digits) minmax(0, 1fr); }
.d1, .d2 { --_digits: 3.5em; } .d3, .d4 { --_digits: 4.5em; } .d5, .d6, .d7 { --_digits: 6em; }
.n { padding-inline-end: .7em; text-align: end; color: var(--_quiet); user-select: none; }
.n::before { content: attr(data-n); }
.code { white-space: pre-wrap; padding-inline-start: 1.6em; text-indent: -1.2em; min-block-size: 1.5em; }
.code::before { content: ' '; display: inline-block; inline-size: 1.2em; text-indent: 0; }
.add { background: var(--_add); } .del { background: var(--_del); }
.code.add::before { content: '+'; content: '+' / 'Added: '; } .code.del::before { content: '-'; content: '-' / 'Removed: '; }
mark { color: inherit; border-radius: 4px; } .add mark { background: var(--_add-word); } .del mark { background: var(--_del-word); }
.none { background: var(--_soft); }
.gap { padding: .35em 1.2em; border-block: 1px solid var(--_line); color: var(--_quiet); font-family: system-ui, sans-serif; }
.gap button { padding: 0 .3em; margin-inline-start: .5em; border: 0; text-decoration: underline; text-underline-offset: .2em; }
.eol { color: var(--_quiet); font-style: italic; user-select: none; }
@media (forced-colors: active) { mark { background: Mark; color: MarkText; } }
${hiddenCss}`;

/** Shows what changed between two texts, by line and by word. */
export class AgentryDiff extends AgentryElement {
  #summary = h('div', { class: 'summary', part: 'summary' });
  #table = h('div', { role: 'table', 'aria-label': 'Changes', part: 'table' });
  #before = '';
  #after = '';
  #mode: 'unified' | 'split' = 'unified';
  #context = 3;
  #stats: DiffStats | null = null;
  #job = 0;
  #queued = false;

  constructor() {
    super(css);
    this.view.append(this.#summary, this.#table);
  }

  connectedCallback(): void { this.upgrade('oldText', 'newText', 'mode', 'context'); this.#queue(); }
  disconnectedCallback(): void { this.#job++; }

  get oldText(): string { return this.#before; }
  set oldText(text: string) { this.#before = String(text ?? ''); this.#queue(); }
  get newText(): string { return this.#after; }
  set newText(text: string) { this.#after = String(text ?? ''); this.#queue(); }

  /** `unified` shows one column, `split` shows both versions side by side. */
  get mode(): 'unified' | 'split' { return this.#mode; }
  set mode(mode: 'unified' | 'split') { this.#mode = mode === 'split' ? 'split' : 'unified'; this.#queue(); }

  /** Unchanged lines kept around each change. `Infinity` shows both files in full. */
  get context(): number { return this.#context; }
  set context(lines: number) { this.#context = Math.max(0, Math.trunc(+lines) || (lines === Infinity ? Infinity : 0)); this.#queue(); }

  /** Lines added and removed, or null until the first diff is ready. */
  get stats(): DiffStats | null { return this.#stats; }

  /** Several properties set together cause one update. */
  #queue(): void {
    this.#job++;
    if (this.#queued || !this.isConnected) return;
    this.#queued = true;
    queueMicrotask(() => { this.#queued = false; if (this.isConnected) void this.#run(++this.#job); });
  }

  #say(...content: (Node | string)[]): void { this.#summary.replaceChildren(...content); }

  async #run(job: number): Promise<void> {
    const encoder = new TextEncoder();
    const [before, after] = [encoder.encode(this.#before), encoder.encode(this.#after)];
    this.#table.ariaBusy = 'true';
    if (before.length + after.length > MAX_BYTES || lines(before) + lines(after) > MAX_LINES) {
      this.#table.replaceChildren();
      this.#say('These files are too large to compare here.');
      return;
    }
    let bytes: Uint8Array;
    try {
      const module = await loadModule('diff');
      if (job !== this.#job) return;
      const context = Math.min(this.#context, MAX_LINES);
      const handle = module.send('wc_diff_open', [], [before, after], [BigInt(context)]) as bigint;
      bytes = module.run('wc_diff_read', [handle], [], [], 'wc_diff_read', (out) => out.slice());
      module.call('wc_diff_free', handle);
    } catch (error) {
      if (job !== this.#job) return;
      console.error('agentry-diff:', error);
      this.#table.replaceChildren();
      this.#say('The changes could not be shown.');
      this.dispatchEvent(new Event('agentry-error'));
      return;
    }
    const data = new Uint32Array(bytes.buffer, 0, bytes.length >> 2);
    const [cut, , , , added, deleted] = data as unknown as number[];
    this.#stats = { added: added!, deleted: deleted! };
    this.#say(added || deleted ? `${added} added, ${deleted} removed` : this.#before === this.#after ? 'No changes' : '');
    if (cut) this.#say(`${added} added, ${deleted} removed. Only the first ${MAX_LINES.toLocaleString()} lines are shown.`);
    if (await this.#draw(job, read(bytes, data))) {
      this.#table.ariaBusy = 'false';
      this.emit('agentry-diff-ready', this.#stats);
    }
  }

  /** Builds rows a slice at a time. Returns whether it finished. */
  async #draw(job: number, rows: Generator<Row>): Promise<boolean> {
    const split = this.#mode === 'split';
    const digits = String(Math.max(lines(this.#before), lines(this.#after))).length;
    this.#table.className = `d${Math.min(digits, 7)}${split ? ' split' : ''}`;
    let group = h('div', { role: 'rowgroup', class: 'group' });
    let first = true;
    let until = performance.now() + SLICE_MS;
    const place = () => {
      if (first) { this.#table.replaceChildren(group); first = false; } else this.#table.append(group);
      group = h('div', { role: 'rowgroup', class: 'group' });
    };
    let gone: Row[] = [], come: Row[] = [];
    const pairs = () => {
      for (let i = 0; i < Math.max(gone.length, come.length); i++) {
        group.append(h('div', { role: 'row', class: 'row' }, ...side(gone[i], 'a'), ...side(come[i], 'b')));
      }
      gone = []; come = [];
    };
    for (const r of rows) {
      if (split && r.kind === DELETE) gone.push(r);
      else if (split && r.kind === INSERT) come.push(r);
      else {
        pairs();
        if (r.kind === GAP) group.append(this.#gap(r.a));
        else if (split) group.append(h('div', { role: 'row', class: 'row' }, ...side(r, 'a'), ...side(r, 'b')));
        else group.append(h('div', { role: 'row', class: 'row' }, number(r.a), number(r.b), code(r)));
      }
      if (group.childElementCount >= GROUP) place();
      if (performance.now() > until) {
        await new Promise<void>(nextFrame);
        if (job !== this.#job) return false;
        until = performance.now() + SLICE_MS;
      }
    }
    pairs();
    place();
    return true;
  }

  #gap(hidden: number): HTMLElement {
    const button = h('button', { type: 'button' }, 'Show all');
    button.addEventListener('click', () => { this.context = Infinity; this.#table.tabIndex = -1; this.#table.focus(); });
    return h('div', { role: 'row' }, h('div', { role: 'cell', class: 'gap' }, `${hidden.toLocaleString()} unchanged ${hidden === 1 ? 'line' : 'lines'}`, button));
  }
}

const lines = (text: string | Uint8Array): number => {
  let n = 1;
  if (typeof text === 'string') for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++;
  else for (let i = text.indexOf(10); i >= 0; i = text.indexOf(10, i + 1)) n++;
  return n;
};

/** Reads the module's rows. Anything out of bounds throws. */
function* read(bytes: Uint8Array, data: Uint32Array): Generator<Row> {
  const [, count, marks, textBytes] = data as unknown as [number, number, number, number];
  const end = HEADER + count * 5 + marks * 2;
  if (end * 4 + textBytes !== bytes.length) throw new Error('agentry-diff: invalid size');
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(end * 4));
  let at = 0, mark = HEADER + count * 5;
  for (let i = HEADER; i < HEADER + count * 5; i += 5) {
    const [kind, a, b, units, marked] = data.subarray(i, i + 5) as unknown as [number, number, number, number, number];
    if (at + units > text.length || mark + marked * 2 > end) throw new Error('agentry-diff: invalid row');
    yield { kind: kind & 255, ended: !(kind & NO_NEWLINE), a, b, text: text.slice(at, at + units), marks: data.subarray(mark, mark + marked * 2) };
    at += units;
    mark += marked * 2;
  }
}

// Plain DOM calls: this runs for every line.
function cell(cls: string): HTMLElement {
  const el = document.createElement('span');
  el.setAttribute('role', 'cell');
  el.className = cls;
  return el;
}

function number(n: number): HTMLElement {
  const el = cell('n');
  if (n) el.dataset.n = String(n);
  return el;
}

function code(r: Row): HTMLElement {
  const el = cell(r.kind === INSERT ? 'code add' : r.kind === DELETE ? 'code del' : 'code');
  let from = 0;
  for (let i = 0; i < r.marks.length; i += 2) {
    const [start, end] = [r.marks[i]!, r.marks[i + 1]!];
    if (start > from) addVisible(el, r.text.slice(from, start));
    const m = document.createElement('mark');
    addVisible(m, r.text.slice(start, end));
    el.append(m);
    from = end;
  }
  if (from < r.text.length) addVisible(el, r.text.slice(from));
  if (!r.ended && r.kind !== EQUAL) el.append(h('span', { class: 'eol' }, ' (no line ending)'));
  return el;
}

function side(r: Row | undefined, which: 'a' | 'b'): [HTMLElement, HTMLElement] {
  return r ? [number(r[which]), code(r)] : [number(0), cell('code none')];
}

define('agentry-diff', AgentryDiff);

declare global {
  interface HTMLElementTagNameMap { 'agentry-diff': AgentryDiff }
}

import { AgentryElement, cardCss, define, h, nextFrame } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';
import { BloodEngine, type TableEngine } from './table-engine.ts';

export interface Column {
  /** Shown instead of the CSV's own heading. */
  label?: string;
  /** How to sort. By default, a column is numeric when its first rows are. */
  type?: 'text' | 'number';
  align?: 'start' | 'end' | 'center';
}
export interface TableSort { column: number; descending?: boolean }

const MAX_BYTES = 64 * 1024 * 1024;
const MAX_CELL = 1_000;
/** Browsers can't lay out much taller boxes, so longer tables scroll proportionally. */
const MAX_HEIGHT = 8_000_000;
const SPARE = 5;

/** Frees the data of tables that were removed and forgotten. */
const forgotten = new FinalizationRegistry<TableEngine>((engine) => engine.free());

const css = `
${cardCss}
.bar { display: flex; flex-wrap: wrap; gap: .4em 1em; align-items: center; padding: calc(var(--_space) * .35) var(--_space); border-block-end: 1px solid var(--_line); }
input[type=search] { flex: 1 1 12em; min-inline-size: 0; padding: .45em 0; border: 0; } input[type=search]::placeholder { color: var(--_quiet); opacity: 1; }
.count { color: var(--_quiet); }
.grid { position: relative; overflow: auto; block-size: var(--agentry-table-height, 24em); contain: strict; }
.row { display: grid; grid-template-columns: repeat(var(--_columns, 1), minmax(9em, 1fr)); min-inline-size: calc(9em * var(--_columns, 1)); block-size: 2.6em; border-block-end: 1px solid var(--_line); }
.head { position: sticky; inset-block-start: 0; z-index: 1; background: linear-gradient(var(--_soft), var(--_soft)) var(--_card); }
.head button { inline-size: 100%; block-size: 100%; position: relative; padding: 0 1em; border: 0; border-radius: 0; text-align: inherit; color: var(--_quiet); background: none; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.head button::after { content: ' ↕'; content: ' ↕' / ''; opacity: .55; } @media (hover: hover) { [aria-sort=none] button:not(:hover, :focus-visible)::after { opacity: 0; } }
/* On numbers, the arrow sits in the margin, so the heading lines up with its column. */
.head .end button::after { position: absolute; inset-inline-end: .15em; }
[aria-sort=ascending] button::after { content: ' ↑'; content: ' ↑' / ''; opacity: 1; } [aria-sort=descending] button::after { content: ' ↓'; content: ' ↓' / ''; opacity: 1; }
.body { position: relative; } .rows { position: absolute; inset-block-start: 0; inset-inline: 0; }
.cell { padding: 0 1em; line-height: 2.6em; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.end { text-align: end; font-variant-numeric: tabular-nums; } .center { text-align: center; }
.rows .row { cursor: default; } .rows .row:hover { background: var(--_soft); }
.active { outline: 2px solid var(--_accent); outline-offset: -2px; } .grid:not(:focus) .active { outline-color: transparent; }
.message { padding: 1em; margin: 0; }
${hiddenCss}`;

/** Shows CSV data that can be sorted, filtered and scrolled, with only the visible rows on the page. */
export class AgentryTable extends AgentryElement {
  #search = h('input', { type: 'search', 'aria-label': 'Filter rows', placeholder: 'Filter rows', part: 'filter' });
  #count = h('span', { class: 'count', role: 'status', part: 'count' });
  #head = h('div', { role: 'row', class: 'row head', part: 'header', 'aria-rowindex': '1' });
  #rows = h('div', { class: 'rows', role: 'rowgroup' });
  #body = h('div', { class: 'body', role: 'presentation' }, this.#rows);
  #grid = h('div', { class: 'grid', role: 'grid', tabindex: '0', 'aria-label': 'Data', part: 'grid' }, h('div', { role: 'rowgroup' }, this.#head), this.#body);
  #message = h('p', { class: 'message', role: 'status', hidden: '' });
  #engine: TableEngine | null = null;
  #columns: readonly Column[] = [];
  #numeric: boolean[] = [];
  #sort: TableSort | null = null;
  #src = '';
  #load = 0;
  #shown = 0;
  #active = 0;
  #height = 36;
  #drawing = false;
  #sizes = globalThis.ResizeObserver ? new ResizeObserver(() => this.#queueDraw()) : null;

  constructor() {
    super(css);
    this.view.append(h('div', { class: 'bar' }, this.#search, this.#count), this.#grid, this.#message);
    this.#grid.hidden = true;
    this.#search.addEventListener('input', () => { this.#top(); this.#view(); });
    this.#grid.addEventListener('scroll', () => this.#queueDraw(), { passive: true });
    this.#grid.addEventListener('keydown', (e) => this.#key(e));
    this.#rows.addEventListener('click', (e) => {
      const row = (e.target as Element).closest<HTMLElement>('.row');
      if (row) { this.#active = +row.dataset.at!; this.#select(); this.#draw(); }
    });
  }

  connectedCallback(): void { this.upgrade('columns', 'filter', 'sort', 'src'); this.#sizes?.observe(this.#grid); }
  disconnectedCallback(): void { this.#sizes?.disconnect(); }

  /** Where to download CSV from. Only your code should set this, never an agent. */
  get src(): string { return this.#src; }
  set src(url: string) { this.#src = String(url ?? ''); if (this.#src) void this.#download(this.#src); }

  /** Labels, types and alignment, in the order of the CSV's columns. */
  get columns(): readonly Column[] { return this.#columns; }
  set columns(columns: readonly Column[]) { this.#columns = structuredClone(columns ?? []) as Column[]; this.#detect(); this.#header(); this.#view(); }

  /** Shows only rows that contain this text in any column, ignoring case. */
  get filter(): string { return this.#search.value; }
  set filter(text: string) { this.#search.value = String(text ?? ''); this.#top(); this.#view(); }

  get sort(): TableSort | null { return this.#sort; }
  set sort(sort: TableSort | null) { this.#sort = sort ? { column: sort.column, descending: !!sort.descending } : null; this.#header(); this.#top(); this.#view(); }

  /** Shows CSV held as bytes or text. The first line holds the headings. */
  async loadCsv(csv: Uint8Array | ArrayBuffer | string): Promise<void> {
    const job = ++this.#load;
    const bytes = typeof csv === 'string' ? new TextEncoder().encode(csv) : new Uint8Array(csv);
    if (bytes.length > MAX_BYTES) return this.#say('This file is larger than 64 MB, so it can’t be shown.');
    try {
      const engine = await BloodEngine.open(bytes);
      if (job !== this.#load) return engine.free();
      this.#free();
      this.#engine = engine;
      forgotten.register(this, engine, engine);
    } catch (error) {
      if (job !== this.#load) return;
      console.error('agentry-table:', error);
      this.dispatchEvent(new Event('agentry-error'));
      return this.#say(error instanceof Error && error.message.includes('CSV') ? error.message : 'The table could not be shown.');
    }
    this.#message.hidden = true;
    this.#grid.hidden = false;
    this.#detect();
    this.#header();
    this.#top();
    this.#view();
  }

  #free(): void { if (this.#engine) { forgotten.unregister(this.#engine); this.#engine.free(); } this.#engine = null; }

  /** Removes the data and frees its memory now, instead of some time after the table is gone. */
  clear(): void { this.#load++; this.#free(); this.#grid.hidden = true; this.#count.textContent = ''; }

  async #download(url: string): Promise<void> {
    this.#say('Loading…');
    const job = ++this.#load;
    try {
      const r = await fetch(url);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const parts: Uint8Array[] = [];
      let size = 0;
      const reader = r.body.getReader();
      for (let p = await reader.read(); !p.done; p = await reader.read()) {
        size += p.value.length;
        if (size > MAX_BYTES || job !== this.#load) { void reader.cancel(); break; }
        parts.push(p.value);
      }
      if (job !== this.#load) return;
      if (size > MAX_BYTES) return this.#say('This file is larger than 64 MB, so it can’t be shown.');
      await this.loadCsv(await new Blob(parts as BlobPart[]).arrayBuffer());
    } catch (error) {
      if (job !== this.#load) return;
      console.error('agentry-table:', error);
      this.#say('The data could not be downloaded.');
      this.dispatchEvent(new Event('agentry-error'));
    }
  }

  #say(text: string): void { this.clear(); this.#message.textContent = text; this.#message.hidden = false; }

  #detect(): void {
    if (!this.#engine) return;
    this.#engine.view('', null);
    const sample = this.#engine.read(0, 50);
    this.#numeric = this.#engine.header.map((_, c) => {
      const type = this.#columns[c]?.type;
      if (type) return type === 'number';
      const values = sample.map((r) => r.cells[c]!.trim()).filter(Boolean);
      return values.length > 0 && values.every((v) => Number.isFinite(Number(v)));
    });
  }

  #align(c: number): string {
    const align = this.#columns[c]?.align;
    // An agent can supply columns, so only known values become a class.
    return align === 'start' || align === 'end' || align === 'center' ? align : this.#numeric[c] ? 'end' : 'start';
  }

  #header(): void {
    if (!this.#engine) return;
    const { header } = this.#engine;
    this.#grid.style.setProperty('--_columns', String(Math.max(1, header.length)));
    this.#grid.setAttribute('aria-colcount', String(header.length));
    const focused = [...this.#head.children].findIndex((c) => c.contains(this.view.activeElement));
    this.#head.replaceChildren(...header.map((name, c) => {
      const button = h('button', { type: 'button' });
      addVisible(button, this.#columns[c]?.label ?? name);
      button.addEventListener('click', () => {
        const s = this.#sort;
        this.sort = s?.column !== c ? { column: c } : s.descending ? null : { column: c, descending: true };
      });
      const on = this.#sort?.column === c;
      return h('div', { role: 'columnheader', class: this.#align(c), 'aria-sort': on ? (this.#sort!.descending ? 'descending' : 'ascending') : 'none' }, button);
    }));
    if (focused >= 0) (this.#head.children[focused]?.firstElementChild as HTMLElement | null)?.focus();
  }

  #top(): void { this.#active = 0; this.#grid.scrollTop = 0; }

  #view(): void {
    const e = this.#engine;
    if (!e) return;
    const s = this.#sort && this.#sort.column >= 0 && this.#sort.column < e.header.length ? this.#sort : null;
    this.#shown = e.view(this.#search.value, s ? { column: s.column, numeric: this.#numeric[s.column]!, descending: !!s.descending } : null);
    this.#count.textContent = this.#shown === e.rows ? `${e.rows.toLocaleString()} rows` : `${this.#shown.toLocaleString()} of ${e.rows.toLocaleString()} rows`;
    this.#grid.setAttribute('aria-rowcount', String(this.#shown + 1));
    this.#draw();
  }

  #queueDraw(): void {
    if (this.#drawing) return;
    this.#drawing = true;
    nextFrame(() => { this.#drawing = false; this.#draw(); });
  }

  /** How scrolling maps to rows. Short tables scroll exactly, very long ones in proportion. */
  #scale(): { visible: number; box: number; first: number } {
    const inner = Math.max(0, this.#grid.clientHeight - this.#height);
    const visible = Math.max(1, Math.floor(inner / this.#height));
    const box = Math.min(this.#shown * this.#height, MAX_HEIGHT);
    const range = Math.max(1, box - inner);
    const first = Math.min(this.#grid.scrollTop / range, 1) * Math.max(0, this.#shown - inner / this.#height);
    return { visible, box, first };
  }

  #draw(): void {
    const e = this.#engine;
    if (!e || this.#grid.hidden) return;
    this.#height = this.#head.offsetHeight || this.#height;
    const { visible, box, first } = this.#scale();
    this.#body.style.blockSize = `${box}px`;
    const from = Math.max(0, Math.floor(first) - SPARE), to = Math.min(this.#shown, Math.floor(first) + visible + SPARE + 2);
    this.#rows.style.transform = `translateY(${this.#grid.scrollTop - (first - from) * this.#height}px)`;
    this.#rows.replaceChildren(...e.read(from, to).map(({ row, cells }, i) => {
      const at = from + i;
      return h('div', { role: 'row', class: at === this.#active ? 'row active' : 'row', id: `r${at}`, 'aria-rowindex': String(at + 2), 'data-at': String(at), 'data-row': String(row) },
        ...cells.map((text, c) => {
          const cell = h('div', { role: 'gridcell', class: `cell ${this.#align(c)}` });
          addVisible(cell, text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text);
          return cell;
        }));
    }));
    if (this.#shown) this.#grid.setAttribute('aria-activedescendant', `r${this.#active}`);
    else this.#grid.removeAttribute('aria-activedescendant');
  }

  #key(e: KeyboardEvent): void {
    if (e.target !== this.#grid || e.ctrlKey || e.metaKey || e.altKey || !this.#shown) return;
    const { visible, box, first } = this.#scale();
    const last = this.#shown - 1;
    const next = { ArrowDown: this.#active + 1, ArrowUp: this.#active - 1, PageDown: this.#active + visible, PageUp: this.#active - visible, Home: 0, End: last }[e.key];
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return this.#select(); }
    if (next === undefined) return;
    e.preventDefault();
    this.#active = Math.max(0, Math.min(last, next));
    // Bring the row into view, at whichever edge it left.
    const top = this.#active < first ? this.#active : this.#active + 1 > first + visible ? this.#active + 1 - visible : null;
    if (top !== null) {
      const inner = this.#grid.clientHeight - this.#height;
      const rows = Math.max(1e-9, this.#shown - inner / this.#height);
      this.#grid.scrollTop = this.#active === last ? box : Math.min(1, top / rows) * (box - inner);
    }
    this.#draw();
  }

  #select(): void {
    const row = this.#engine?.read(this.#active, this.#active + 1)[0]?.row;
    if (row !== undefined) this.emit('agentry-row-select', { row });
  }
}

define('agentry-table', AgentryTable);

declare global {
  interface HTMLElementTagNameMap { 'agentry-table': AgentryTable }
}

// The JavaScript rival for the table gate: typed arrays for field positions, one folded string that
// is searched as a whole, and numeric keys sorted as numbers. Same results as core/tablew.
const fold = (s) => {
  const lower = s.toLowerCase(); // fast, and right unless a letter turned into several
  return lower.length === s.length ? lower : Array.from(s, (c) => { const l = c.toLowerCase(); return [...l].length === 1 ? l : c; }).join('');
};

export class JsEngine {
  constructor(bytes, delimiter = ',') {
    const text = (this.text = new TextDecoder().decode(bytes));
    const d = delimiter.charCodeAt(0), n = text.length;
    let cap = Math.max(1024, n >> 3), f = 0;
    let starts = new Uint32Array(cap), ends = new Uint32Array(cap);
    const records = [0];
    const push = (a, b) => {
      if (f === cap) { cap *= 2; const s = new Uint32Array(cap), e = new Uint32Array(cap); s.set(starts); e.set(ends); starts = s; ends = e; }
      starts[f] = a; ends[f++] = b;
    };
    this.escaped = new Set();
    let i = 0;
    while (i < n) {
      if (text.charCodeAt(i) === 34) {
        const a = ++i;
        for (;;) { i = text.indexOf('"', i); if (i < 0) throw new Error('bad'); if (text.charCodeAt(i + 1) !== 34) break; this.escaped.add(f); i += 2; }
        push(a, i++);
      } else {
        const a = i;
        for (; i < n; i++) { const c = text.charCodeAt(i); if (c === d || c === 10 || c === 13) break; }
        push(a, i);
      }
      const c = text.charCodeAt(i);
      if (c === d) { i++; if (i === n) push(n, n); else continue; }
      if (c === 13 && text.charCodeAt(i + 1) === 10) i++;
      i++;
      records.push(f);
    }
    if (records.at(-1) !== f) records.push(f);
    this.starts = starts; this.ends = ends; this.records = Uint32Array.from(records);
    this.rows = Math.max(0, records.length - 2);
    this.columns = records[1] ?? 0;
    this.header = Array.from({ length: this.columns }, (_, c) => this.cell(-1, c));
    this.order = Uint32Array.from({ length: this.rows }, (_, i) => i);
    this.shown = this.order;
    this.sort = '';
  }
  cell(row, c) {
    const i = this.records[row + 1] + c;
    if (i >= this.records[row + 2]) return '';
    const s = this.text.slice(this.starts[i], this.ends[i]);
    return this.escaped.has(i) ? s.replaceAll('""', '"') : s;
  }
  view(query, sort) {
    const key = JSON.stringify(sort);
    if (key !== this.sort) {
      this.sort = key;
      const order = Uint32Array.from({ length: this.rows }, (_, i) => i);
      if (sort) {
        const sign = sort.descending ? -1 : 1;
        if (sort.numeric) {
          const keys = new Float64Array(this.rows);
          for (let r = 0; r < this.rows; r++) { const s = this.cell(r, sort.column); const x = s === '' ? NaN : Number(s); keys[r] = x !== x ? Infinity : x * sign; }
          order.sort((a, b) => keys[a] - keys[b] || a - b);
        } else {
          const keys = Array.from({ length: this.rows }, (_, r) => fold(this.cell(r, sort.column)));
          order.sort((a, b) => (keys[a] < keys[b] ? -sign : keys[a] > keys[b] ? sign : a - b));
        }
      }
      this.order = order;
    }
    if (!query) { this.shown = this.order; return this.rows; }
    if (!this.folded) {
      const parts = [];
      this.foldedEnds = new Uint32Array(this.rows);
      let at = 0;
      for (let r = 0; r < this.rows; r++) { for (let c = 0; c < this.columns; c++) { const s = this.cell(r, c); parts.push(s, '\x1f'); at += s.length + 1; } this.foldedEnds[r] = at; }
      const joined = parts.join('');
      this.folded = joined.toLowerCase();
      if (this.folded.length !== joined.length) this.folded = fold(joined);
    }
    const needle = fold(query), hit = new Uint8Array(this.rows);
    for (let at = this.folded.indexOf(needle), r = 0; at >= 0; at = this.folded.indexOf(needle, this.foldedEnds[r])) { while (this.foldedEnds[r] <= at) r++; hit[r] = 1; }
    this.shown = this.order.filter((r) => hit[r]);
    return this.shown.length;
  }
  read(from, to) { return Array.from(this.shown.subarray(from, to), (row) => ({ row, cells: Array.from({ length: this.columns }, (_, c) => this.cell(row, c)) })); }
  free() {}
}

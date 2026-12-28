import { loadModule } from './shell/loader.ts';
import type { Module } from './shell/memory.ts';

export interface Page { row: number; cells: string[] }
/** Reads CSV and keeps one filtered, sorted view of it. */
export interface TableEngine {
  readonly rows: number;
  readonly header: string[];
  /** Rows shown now. */
  view(query: string, sort: { column: number; numeric: boolean; descending: boolean } | null): number;
  read(from: number, to: number): Page[];
  free(): void;
}

/** Blood's engine. The CSV stays in the module; only visible rows come out. */
export class BloodEngine implements TableEngine {
  readonly rows: number;
  readonly header: string[];
  #sort = '';
  private constructor(private m: Module, private h: bigint) {
    this.rows = Number(m.call('wc_table_rows', h));
    this.header = this.#read(0, 0, 1)[0]?.cells ?? [];
  }

  static async open(csv: Uint8Array, delimiter = ','): Promise<BloodEngine> {
    const m = await loadModule('table');
    const h = m.send('wc_table_open', [], [csv], [delimiter.charCodeAt(0)]) as bigint;
    if (!h) throw new Error('This is not valid CSV.');
    return new BloodEngine(m, h);
  }

  view(query: string, sort: { column: number; numeric: boolean; descending: boolean } | null): number {
    const key = JSON.stringify(sort);
    const changed = key !== this.#sort && !(sort === null && this.#sort === '');
    this.#sort = key;
    return Number(this.m.send('wc_table_view', [this.h], [query], [changed ? 1 : 0, sort ? sort.column : 0xffffffff, sort ? +sort.numeric | (+sort.descending << 1) : 0]));
  }

  read(from: number, to: number): Page[] { return this.#read(from, to, 0); }

  #read(from: number, to: number, header: number): Page[] {
    const args = [this.h, from, to, header] as unknown as bigint[];
    return this.m.run('wc_table_read', args, [], [], 'wc_table_read', (bytes) => {
      const [count, columns] = new Uint32Array(bytes.buffer, bytes.byteOffset, 2) as unknown as [number, number];
      const start = 2 + count * (1 + columns);
      if (start * 4 > bytes.length) throw new Error('agentry-table: invalid size');
      const words = new Uint32Array(bytes.buffer, bytes.byteOffset, start);
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(start * 4));
      let at = 0, w = 2;
      return Array.from({ length: count }, () => ({
        row: words[w++]!,
        cells: Array.from({ length: columns }, () => text.slice(at, (at += words[w++]!))),
      }));
    });
  }

  free(): void { if (!this.m.dead) this.m.call('wc_table_free', this.h); }
}

// The only code that turns a Blood module's output into page elements. The module is not trusted:
// anything outside the tables below, or out of bounds, throws and nothing more is built.

const OPEN = 1, CLOSE = 2, TEXT = 3, APPEND = 4, VOID = 5;
const HEADER = 5;
const MAX_DEPTH = 256;
/** Matches the limit in core/wire: 16 MB, counting 32 bytes an instruction. */
const MAX_OUTPUT = 16 << 20;

export class BuildError extends Error {}

/** `[tag, class, ARIA role]`. No scripts, frames, forms, styles or media. */
type Spec = readonly [tag: string, cls?: string, role?: string];
export const TAGS: Readonly<Record<number, Spec>> = {
  1: ['p'], 2: ['h1'], 3: ['h2'], 4: ['h3'], 5: ['h4'], 6: ['h5'], 7: ['h6'],
  8: ['blockquote'], 9: ['ul'], 10: ['ol'], 11: ['li'], 12: ['pre'], 13: ['code'],
  14: ['div', 'scroll'], 15: ['table'], 16: ['thead'], 17: ['tbody'], 18: ['tr'], 19: ['th'], 20: ['td'],
  21: ['em'], 22: ['strong'], 23: ['del'], 24: ['code', 'inline'],
  25: ['a'], 26: ['span', 'image'], 27: ['br'], 28: ['hr'], 29: ['span', 'task', 'img'],
};
const PRE = 12, CODE_BLOCK = 13, SCROLL = 14, TH = 19, TD = 20, LINK = 25, IMAGE = 26, TASK = 29;
const ALIGN = ['', 'start', 'end', 'center'];

/** What a finished block hands to the element: an address to check, or text to scan for citations. */
export type Pending =
  | { kind: 'link'; node: HTMLElement; address: string; title: string }
  | { kind: 'image'; node: HTMLElement; address: string; title: string; description: string }
  | { kind: 'text'; node: Text };

export interface Options {
  /** Called once an element's block is complete. Until then it is inert. */
  activate(p: Pending): void;
  /** Whether plain text should be reported too. */
  scanText?: boolean;
}

export class Builder {
  #pending: Pending[] = [];
  constructor(readonly root: HTMLElement, public options: Options) {}

  clear(): void {
    this.root.replaceChildren();
    this.#pending = [];
  }

  /**
   * Applies one patch. While `streaming`, the last block may still change, so its links, images and
   * citations stay inactive. Returns whether the module stopped at its output limit.
   */
  apply(bytes: Uint8Array, streaming: boolean): boolean {
    const full = this.#build(bytes);
    this.settle(streaming);
    return full;
  }

  /** Activates everything in completed blocks. */
  settle(streaming: boolean): void {
    if (!this.#pending.length) return;
    const last = streaming ? this.root.lastChild : null;
    const wait: Pending[] = [];
    for (const p of this.#pending) {
      if (last?.contains(p.node)) wait.push(p);
      else if (this.root.contains(p.node)) this.options.activate(p);
    }
    this.#pending = wait;
  }

  #build(bytes: Uint8Array): boolean {
    const bad = (why: string): never => { throw new BuildError(why); };
    if (bytes.length < HEADER * 4 || bytes.byteOffset % 4) bad('header');
    const words = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length >> 2);
    const pathLength = words[1]!, count = words[2]!, textBytes = words[3]!;
    const start = HEADER + pathLength, end = start + count * 2;
    if (!pathLength || pathLength > MAX_DEPTH || count * 32 + textBytes > MAX_OUTPUT * 2 || end * 4 + textBytes !== bytes.length) bad('size');
    // ignoreBOM keeps the length the module counted.
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(end * 4));

    // Walk to the resume point, dropping everything after it.
    let parent: Node = this.root;
    let depth = 0; // open elements built by this patch
    const parents: Node[] = [];
    for (let i = 0; i < pathLength; i++) {
      const index = words[HEADER + i]!;
      const kept = i === pathLength - 1 ? index : index + 1;
      if (kept > parent.childNodes.length) bad('path');
      const grows = i === pathLength - 1 && count > 0 && (words[start]! & 255) === APPEND;
      while (parent.childNodes.length > kept + (grows ? 1 : 0)) parent.lastChild!.remove();
      if (i < pathLength - 1) {
        const next: Node = parent.childNodes[index]!;
        if (!(next instanceof HTMLElement)) bad('path');
        parents.push(parent);
        parent = next;
      }
    }

    let at = 0;
    for (let i = start; i < end; i += 2) {
      const word = words[i]!, units = words[i + 1]!;
      const op = word & 255, tag = (word >> 8) & 255, aux = word >>> 16;
      if (at + units > text.length) bad('text');
      const part = units ? text.slice(at, at + units) : '';
      at += units;
      if (op === TEXT) {
        const node = document.createTextNode(part);
        parent.appendChild(node);
        if (this.options.scanText && ![parent, ...parents].some(quoted)) this.#pending.push({ kind: 'text', node });
      } else if (op === OPEN) {
        if (parents.length >= MAX_DEPTH) bad('depth');
        parents.push(parent);
        parent = this.#create(tag, aux, part);
        depth++;
      } else if (op === CLOSE) {
        const done = parent;
        parent = parents.pop() ?? bad('close');
        // Elements join the page once complete, which avoids repeated layout.
        if (depth > 0) { depth--; parent.appendChild(done); }
      } else if (op === VOID) {
        parent.appendChild(this.#create(tag, aux, part));
      } else if (op === APPEND && i === start) {
        const node = parent.childNodes[words[start - 1]!];
        if (!(node instanceof Text)) throw new BuildError('append');
        node.appendData(part);
      } else bad('op');
    }
    if (parents.length && count) bad('unclosed');
    if (at !== text.length) bad('text');
    return words[0] === 1;
  }

  #create(tag: number, aux: number, payload: string): HTMLElement {
    const spec = TAGS[tag];
    if (!spec) throw new BuildError(`tag ${tag}`);
    const el = document.createElement(spec[0]);
    if (spec[1]) el.className = spec[1];
    if (spec[2]) el.setAttribute('role', spec[2]);
    switch (tag) {
      case PRE: case SCROLL: el.tabIndex = 0; break; // so keyboards can scroll it
      case CODE_BLOCK: if (payload) el.dataset.language = payload.slice(0, 64); break;
      case 10: if (/^\d{1,9}$/.test(payload)) (el as HTMLOListElement).start = +payload; break;
      case TH: (el as HTMLTableCellElement).scope = 'col'; // falls through
      case TD: if (ALIGN[aux]) el.className = ALIGN[aux]!; break;
      case TASK: el.className = aux ? 'task done' : 'task'; el.ariaLabel = aux ? 'Done' : 'Not done'; break;
      case LINK: {
        const [address = '', title = ''] = payload.split('\0');
        this.#pending.push({ kind: 'link', node: el, address, title });
        break;
      }
      case IMAGE: {
        const [address = '', title = '', description = ''] = payload.split('\0');
        el.textContent = description;
        this.#pending.push({ kind: 'image', node: el, address, title, description });
        break;
      }
    }
    return el;
  }
}

/** Citations aren't looked for inside code or links. */
const quoted = (n: Node): boolean => n.nodeName === 'CODE' || n.nodeName === 'A';

// Turns text that arrives in bursts into an even flow. One spring follows what has arrived, so speed changes
// gradually and never overshoots. A second one follows the first, and the letters between the two are fading in.

/** A spring that settles without bouncing. `pull` is how hard it pulls, per second. */
export class Spring {
  at = 0;
  speed = 0;
  /** Exact for any step, so a slow frame can't make it unstable. */
  move(to: number, pull: number, seconds: number): number {
    const off = this.at - to, push = this.speed + pull * off, left = Math.exp(-pull * seconds);
    this.speed = (this.speed - pull * push * seconds) * left;
    return (this.at = to + (off + push * seconds) * left);
  }
  rest(at: number): void { this.at = at; this.speed = 0; }
}

export const still = (): boolean => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A line that means nothing yet, such as "-" or "##". After a paragraph, a lone "-" would even turn it into a heading. */
const MARKER = /^\s*(?:[-=+*_#>~:\s]+|\d+[.)]?\s*)$/;
/** Lines that only make sense whole: table rows and code fences. */
const WHOLE = /^\s*(?:\||```|~~~)/;
/** Markup that is complete. It is blanked out first, so what closes one piece isn't taken for the start of another. */
const CLOSED = [/`[^`]+`/g, /!?\[[^\]]*\](?:\([^)]*\)|(?!\())/g, /\*\*.+?\*\*/g, /~~.+?~~/g, /(?<![*\w])\*(?![*\s])[^*]+\*/g];
/** Markup still open at the end of a line, and what closes it. */
const OPEN: [RegExp, RegExp][] = [
  [/`[^`]*$/, /`/], [/\*\*(?!\s)(?:(?!\*\*).)*$/, /\*\*/], [/~~(?:(?!~~).)*$/, /~~/],
  [/!?\[[^\]]*$/, /\](?:\([^)]*\))?/], [/!?\[[^\]]*\]\([^)]*$/, /\)/], [/(?<![*\w])\*(?![*\s])[^*]*$/, /\*/],
];

/**
 * The best place to stop near `want`, at least `from`: after a word, and never inside markup that would
 * show its raw characters. `done` means no more text is coming.
 */
export function stop(text: string, from: number, want: number, done: boolean): number {
  const end = text.length;
  const word = (i: number): number => { const m = /^\S{0,32}/.exec(text.slice(i, i + 32))!; return i + m[0].length; };
  let at = Math.min(Math.max(want, from), end);
  if (at > 0 && /\S/.test(text[at - 1]!)) at = word(at);
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const newline = text.indexOf('\n', at);
  const close = newline < 0 ? end : newline, whole = newline >= 0 || done;
  if (at === start) return at;
  const line = text.slice(start, at);
  if (WHOLE.test(line)) {
    // A table is only a table once the line under its heading is there.
    const before = text.slice(text.lastIndexOf('\n', start - 2) + 1, Math.max(start - 1, 0));
    const second = line.trimStart()[0] === '|' && !/^\s*\|/.test(before) ? text.indexOf('\n', close + 1) : close;
    if (done) return second < 0 ? end : second;
    return whole && second >= 0 ? second : Math.max(from, start);
  }
  if (MARKER.test(line)) {
    const next = word(at + /^[^\S\n]*/.exec(text.slice(at))![0].length);
    return whole || next < end ? Math.min(next, Math.max(close, at)) : Math.max(from, start);
  }
  const near = Math.max(start, at - 500); // enough for any markup, and quick on very long lines
  for (const [open, shut] of OPEN) {
    const begun = open.exec(CLOSED.reduce((rest, pair) => rest.replace(pair, (m) => ' '.repeat(m.length)), text.slice(near, at)));
    if (!begun) continue;
    const closing = shut.exec(text.slice(at, close));
    if (closing) at += closing.index + closing[0].length;
    else if (!whole) return Math.max(from, near + begun.index);
  }
  return at;
}

const LEVELS = 6;
/** Colours the last letters of an element more lightly towards the end, without adding anything to the page. */
export class Fade {
  #mine: [Highlight, StaticRange][] = [];

  static css = Array.from({ length: LEVELS }, (_, i) => `::highlight(agentry-fade-${i}) { color: color-mix(in srgb, var(--_base) ${Math.round(((i + 0.5) / LEVELS) * 100)}%, transparent); }`).join('\n');

  clear(): void { for (const [group, range] of this.#mine) group.delete(range); this.#mine = []; }

  /** Fades the last `length` letters of `root`. */
  draw(root: Node, length: number): void {
    this.clear();
    if (length < 1 || !globalThis.CSS?.highlights) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null = root;
    while (node.lastChild) node = node.lastChild;
    walk.currentNode = node;
    if (!(node instanceof Text)) node = walk.previousNode();
    let left = node instanceof Text ? node.length : 0;
    for (let level = 0; level < LEVELS && node; level++) {
      const to = node, toAt = left;
      let need = Math.ceil(length / LEVELS);
      while (need > left) {
        need -= left;
        const previous: Node | null = walk.previousNode();
        if (!previous) { need = left = 0; break; }
        node = previous;
        left = (node as Text).length;
      }
      left -= need;
      const range = new StaticRange({ startContainer: node!, startOffset: left, endContainer: to, endOffset: toAt });
      const name = `agentry-fade-${level}`;
      let group = CSS.highlights.get(name);
      if (!group) CSS.highlights.set(name, (group = new Highlight()));
      group.add(range);
      this.#mine.push([group, range]);
    }
  }
}

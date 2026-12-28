// Reads JSON text without converting it, so big numbers, repeated keys and key order stay exactly
// as sent. The text must already have passed `JSON.parse`.

export interface Entry {
  /** The key as written, with quotes; null inside a list. */
  key: string | null;
  start: number;
  end: number;
  /** How many entries a list or object holds; -1 for a plain value. */
  count: number;
}

const STEP = /["[\]{},:]/g;

/** Where the string that opens at `at` ends. */
function stringEnd(s: string, at: number): number {
  for (let i = at + 1; ; i++) {
    i = s.indexOf('"', i);
    if (i < 0) return s.length;
    let slashes = 0;
    while (s.charCodeAt(i - 1 - slashes) === 92) slashes++;
    if (slashes % 2 === 0) return i + 1;
  }
}

const isSpace = (c: number) => c === 32 || (c >= 9 && c <= 13);
export function trim(s: string, start: number, end: number): [number, number] {
  while (start < end && isSpace(s.charCodeAt(start))) start++;
  while (end > start && isSpace(s.charCodeAt(end - 1))) end--;
  return [start, end];
}

/** The direct entries of the list or object at `start`. */
export function entries(s: string, start: number): Entry[] {
  const out: Entry[] = [];
  let depth = 0, from = start + 1, key: string | null = null, count = -1, empty = true;
  const push = (end: number) => {
    const [a, b] = trim(s, from, end);
    if (b > a) out.push({ key, start: a, end: b, count: count < 0 ? -1 : empty ? 0 : count + 1 });
    key = null; count = -1; empty = true; from = end + 1;
  };
  const step = new RegExp(STEP);
  step.lastIndex = start + 1;
  for (let m = step.exec(s); m; m = step.exec(s)) {
    const at = m.index, c = m[0];
    if (depth === 1 && empty && c !== ']' && c !== '}') empty = false;
    if (c === '"') step.lastIndex = stringEnd(s, at);
    else if (c === '[' || c === '{') { if (depth++ === 0) count = 0; }
    else if (c === ']' || c === '}') {
      if (depth === 0) { push(at); break; }
      // A list holding one number has no other mark inside it.
      if (depth === 1 && empty) { const [a, b] = trim(s, lastOpen(s, from), at); empty = b <= a; }
      depth--;
    } else if (c === ',') { if (depth === 0) push(at); else if (depth === 1) count++; }
    else if (depth === 0) { const [a, b] = trim(s, from, at); key = s.slice(a, b); from = at + 1; }
  }
  return out;
}

/** Just inside the bracket that opens the value starting at or after `from`. */
const lastOpen = (s: string, from: number): number => trim(s, from, s.length)[0] + 1;

/** Indents JSON text without changing any value in it. */
export function pretty(s: string): string {
  let out = '', depth = 0, from = 0;
  const line = () => '\n' + '  '.repeat(Math.min(depth, 64));
  const step = new RegExp(STEP);
  const flush = (to: number) => { const [a, b] = trim(s, from, to); out += s.slice(a, b); };
  for (let m = step.exec(s); m; m = step.exec(s)) {
    const at = m.index, c = m[0];
    flush(at);
    from = at + 1;
    if (c === '"') { from = step.lastIndex = stringEnd(s, at); out += s.slice(at, from); }
    else if (c === '[' || c === '{') {
      const [next] = trim(s, at + 1, s.length);
      if (s[next] === ']' || s[next] === '}') { out += c + s[next]; from = step.lastIndex = next + 1; }
      else { depth++; out += c + line(); }
    } else if (c === ']' || c === '}') { depth--; out += line() + c; }
    else if (c === ',') out += c + line();
    else out += ': ';
  }
  flush(s.length);
  return out;
}

/** Why `JSON.parse` would change this text's meaning, or null when it wouldn't. */
export function inexact(s: string): string | null {
  // Strings are skipped first, so digits inside them don't count.
  const bare = s.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  for (const [n] of bare.matchAll(/-?\d[\d.eE+-]*/g)) {
    if (/^-?\d+$/.test(n) ? n !== '-0' && BigInt(n) !== toBig(Number(n)) : n.replace(/[eE].*|[-.]|^0\.0*/g, '').length > 15) return `The number ${n} is too precise to edit here.`;
  }
  const repeated = (at: number): string | null => {
    const seen = new Set<string>();
    for (const e of entries(s, at)) {
      if (e.key !== null) {
        const key = JSON.parse(e.key) as string;
        if (seen.has(key)) return `The key ${e.key} appears twice.`;
        seen.add(key);
      }
      const inner = e.count > 0 ? repeated(e.start) : null;
      if (inner) return inner;
    }
    return null;
  };
  const [start] = trim(s, 0, s.length);
  return s[start] === '{' || s[start] === '[' ? repeated(start) : null;
}
const toBig = (n: number): bigint | null => (Number.isFinite(n) ? BigInt(n) : null);

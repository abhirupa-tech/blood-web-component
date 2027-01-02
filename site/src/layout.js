// Decides where every letter lies at each step. One letter keeps its tile from the first step to the last.
import { ELEMENTS } from './engine.js';

const WHITE = [1, 1, 1], SLATE = [0.373, 0.412, 0.459], RUST = [0.761, 0.318, 0.165], PALE = [0.925, 0.933, 0.94], STONE = [0.957, 0.949, 0.933];
const BOLD = "700 50px 'Instrument Sans'", MONO = "400 40px 'DM Mono'";
const BLOCKS = new Set([1, 2, 3, 4, 5, 6, 7, 11, 12, 18]), HEAD = { 2: 1.9, 3: 1.6, 4: 1.35 };
export const HTML = /<\/?[a-z][^<>]*>/gi;
const encoder = new TextEncoder();

/** Splits a reply the way a model sends it, about one word at a time. */
export const pieces = (text) => text.match(/\s*\S+\s*?(?=\s|$)|\s+$/g) ?? [];

/** Finds the letters of each text instruction in the source. Markdown's own marks are left over. */
function match(source, list) {
  const owner = new Array(source.length).fill(-1);
  let at = 0;
  list.forEach((it, n) => {
    if (it.op !== 'text') return;
    const whole = source.join('').indexOf(it.text, source.slice(0, at).join('').length);
    for (const ch of it.text) {
      let i = at;
      while (i < source.length && source[i] !== ch) i++;
      if (i < source.length && (whole >= 0 || i - at < 12)) { owner[i] = n; at = i + 1; }
    }
  });
  return owner;
}

/** All tiles, each with its state at every step. */
export function arrange(text, more, { first, patch }, atlas) {
  const source = [...text], extra = [...more.replace(/^\s+/, '')], owner = match(source, first.list);
  const things = [];
  const print = (label, font, high) => { const g = atlas.get(label, font); return { rect: g.rect, pw: g.wide * high, ph: high }; };
  /** A letter as part of a word: as wide as it really is, so its neighbours join up. */
  const joined = (ch, high, tall) => { const g = atlas.get(ch === ' ' ? '\u2002' : ch), wide = (ch === ' ' ? 0.2 : g.advance) * high; return { ...base, ...(ch === ' ' ? {} : { rect: g.rect, pw: g.wide * high, ph: high }), w: wide + 0.03, h: tall, round: 0.01, wide }; };
  const still = { rect: [0, 0, 0, 0], pw: 1, ph: 1 };
  const base = { z: 0.12, w: 0.92, h: 0.92, deep: 0.26, round: 0.2, colour: WHITE, solid: 1, ...still };
  const gone = (s) => ({ ...s, w: 0, h: 0, deep: 0, solid: 0, pw: 0, ph: 0 });
  const box = (list) => { let l = Infinity, r = -Infinity, t = -Infinity, b = Infinity; for (const p of list) { l = Math.min(l, p.x - p.w / 2); r = Math.max(r, p.x + p.w / 2); t = Math.max(t, p.y + p.h / 2); b = Math.min(b, p.y - p.h / 2); } return { l, r, t, b, w: r - l, h: t - b }; };
  /** Moves a group to the middle of the table. */
  const centre = (list) => { const real = list.filter(Boolean); if (!real.length) return { w: 1, h: 1, dx: 0, up: 0 }; const k = box(real), dx = -(k.l + k.r) / 2, up = -(k.t + k.b) / 2; for (const p of real) { p.x += dx; p.y += up; } return { ...k, dx, up }; };

  // 0: words arrive, a few to a line, each piece at its own height.
  const arrive = [];
  let x = 0, y = 0, c = 0;
  for (const [n, piece] of pieces(text).entries()) {
    const list = [...piece], tiles = list.map((ch) => (/\s/.test(ch) ? null : joined(ch, 1.6, 1.3))), width = tiles.reduce((sum, t) => sum + (t?.wide ?? 0), 0);
    if (x && x + width > 15) { x = 0; y -= 2.1; }
    const z = 0.25 + ((n * 7) % 5) * 0.22;
    for (const t of tiles) { arrive[c++] = t ? { ...t, x: x + t.wide / 2, y, z } : gone({ ...base, x, y, z }); x += t?.wide ?? 0; }
    if (width) x += 0.55;
  }
  for (; c < source.length; c++) arrive[c] = gone({ ...base, x, y });
  const s0 = centre(arrive);

  // 1: bytes in memory, sixteen to a row, under glass.
  const memory = [];
  let cell = 0;
  for (const ch of source) {
    const bytes = [...encoder.encode(ch)], col = cell % 16, n = Math.min(bytes.length, 16 - col);
    memory.push({ ...base, ...print(bytes.map((b) => b.toString(16).padStart(2, '0')).join(' '), MONO, 0.82), x: col * 1.12 + ((n - 1) * 1.12) / 2, y: -Math.floor(cell / 16) * 1.12, w: 0.94 + (n - 1) * 1.12, h: 0.94, round: 0.12 });
    cell += bytes.length;
  }
  const s1 = centre(memory);

  // 2: instructions, in order. Each block starts a row; what is inside moves right.
  const chips = first.list.map((it, n) => ({ it, n })).filter(({ it }) => it.op !== 'text'), chipAt = new Map(), told = new Array(source.length);
  let depth = 0, row = 0, at = 0;
  const indent = () => depth * 1.4, line = () => { row -= 1.4; at = indent(); };
  first.list.forEach((it, n) => {
    if (it.op === 'text') {
      source.forEach((ch, i) => { if (owner[i] !== n) return; if (at > 19) line(); const t = joined(ch, 1.35, 1); told[i] = { ...t, x: at + t.wide / 2, y: row }; at += t.wide; });
      at += 0.25;
      return;
    }
    if (it.op === 'close') depth--;
    const label = it.op === 'close' ? 'end' : it.tag, g = print(label, undefined, 1.1), w = Math.max(g.pw + 0.35, 1.3);
    if (at > indent() && (it.op !== 'close' && (BLOCKS.has(it.number) || it.number === 9 || it.number === 10))) line();
    if (at + w > 20) line();
    chipAt.set(n, { ...base, ...g, x: at + w / 2, y: row, w, h: 1, round: 0.5, colour: it.op === 'close' ? PALE : SLATE });
    at += w + 0.25;
    if (it.op === 'open') depth++;
    if (it.op === 'close' && (BLOCKS.has(it.number) || depth === 0)) line();
  });
  const s2 = centre([...told, ...chipAt.values()]);

  // 3: the fixed list, with the text waiting below it.
  const COLS = 6, spot = (number) => ({ x: ((number - 1) % COLS) * 3.5, y: -Math.floor((number - 1) / COLS) * 1.5 });
  const shelf = ELEMENTS.map((e) => ({ ...base, ...print(e.tag, undefined, 0.92), ...spot(e.number), z: 0.05, w: 3.2, h: 1.2, deep: 0.14, round: 0.3, colour: STONE }));
  const waiting = [];
  at = 0; row = -9.6;
  source.forEach((ch, i) => { if (owner[i] < 0) return; if (i && owner[i - 1] !== owner[i]) at += 0.5; if (at > 20) { at = 0; row -= 1.45; } const t = joined(ch, 1.45, 1.1); waiting[i] = { ...t, x: at + t.wide / 2 - 1.6, y: row }; at += t.wide; });
  const s3 = centre([...shelf, ...waiting]);
  // What looks like HTML never became an instruction. It is marked here, and stays text.
  const flat = source.join(''), marked = new Set();
  for (const m of flat.matchAll(HTML)) { const from = [...flat.slice(0, m.index)].length; for (let i = from; i < from + [...m[0]].length; i++) if (waiting[i]) { marked.add(i); waiting[i].colour = RUST; waiting[i].z = 0.5; } }

  // 4 and 5: the page. Letters take their real widths, and their tiles melt into the paper.
  const paper = [], added = [], dots = [], blockAt = new Map();
  let px = 0, py = 0, size = 1, bold = 0, inset = 0, lists = 0;
  const WIDE = 17;
  const typeset = (list, chars, letters, into, own) => {
    list.forEach((it, n) => {
      if (it.op === 'open' || it.op === 'void') {
        if (BLOCKS.has(it.number)) { size = HEAD[it.number] ?? 1; if (it.number > 1 && it.number < 8) bold++; inset = lists * 1.1; px = inset; if (it.number === 11) dots.push({ x: inset - 0.55, y: py, own }); }
        if (it.number === 9 || it.number === 10) lists++;
        if (it.number === 22 || it.number === 19) bold++;
        if (it.number === 27) { px = inset; py -= 1.35 * size; }
        blockAt.set(own ? `+${n}` : n, { x: px, y: py });
      } else if (it.op === 'text') {
        const mine = letters(n, it);
        mine.forEach((i, k) => {
          const ch = chars[i], g = atlas.get(ch === ' ' ? '\u2002' : ch, bold ? BOLD : undefined), step = (ch === ' ' ? 0.17 : g.advance) * 1.25 * size;
          // Break before a word that doesn't fit.
          if (ch !== ' ' && (k === 0 || chars[mine[k - 1]] === ' ')) { let w = 0; for (let j = k; j < mine.length && chars[mine[j]] !== ' '; j++) w += atlas.get(chars[mine[j]], bold ? BOLD : undefined).advance * 1.25 * size; if (px > inset && px + w > WIDE) { px = inset; py -= 1.3 * size; } }
          into[i] = { ...base, ...(ch === ' ' ? {} : print(ch, bold ? BOLD : undefined, 1.25 * size)), x: px + step / 2, y: py, z: 0.05, w: step + 0.4 * size, h: 1.25 * size, deep: 0.02, round: 0.05, solid: 0 };
          px += step;
        });
      } else {
        if (it.number === 9 || it.number === 10) { lists--; py -= 0.35; }
        if (it.number === 22 || it.number === 19) bold--;
        if (it.number === 19 || it.number === 20) px += 1.2;
        if (BLOCKS.has(it.number)) { if (it.number > 1 && it.number < 8) bold--; py -= (it.number === 11 || it.number === 18 ? 1.45 : 1.85) * Math.min(size, 1.3); size = 1; px = inset = lists * 1.1; }
      }
    });
  };
  // Closing instructions carry no element, so look up what each one closes.
  const closes = (list) => { const open = []; return list.map((it) => { if (it.op === 'open') open.push(it.number); return it.op === 'close' ? { ...it, number: open.pop() ?? 0 } : it; }); };
  typeset(closes(first.list), source, (n) => source.map((_, i) => i).filter((i) => owner[i] === n), paper, false);
  typeset([{ op: 'open', number: 1 }, { op: 'text', text: more }, { op: 'close', number: 1 }], extra, () => extra.map((_, i) => i), added, true);
  // The new line stays tinted, so it is clear what moved.
  for (const a of added) if (a) Object.assign(a, { w: a.w - 0.4 + 0.01, h: 1.7, deep: 0.03, solid: 1, colour: [0.984, 0.91, 0.87] });
  const bullets = dots.map((d) => ({ ...base, x: d.x, y: d.y, z: 0.05, w: 0.2, h: 0.2, deep: 0.02, round: 0.1, colour: SLATE }));
  const s4 = centre([...paper, ...added, ...bullets]);
  s4.w = Math.max(s4.w, 14);

  const drop = (s, z = 9) => ({ ...s, z: s.z + z });
  const near = (i) => { for (let j = i; j < source.length; j++) if (owner[j] >= 0) { for (let n = owner[j] - 1; n >= 0; n--) if (chipAt.has(n)) return chipAt.get(n); break; } return [...chipAt.values()].at(-1) ?? { ...base, x: 0, y: 0 }; };
  source.forEach((ch, i) => {
    const used = owner[i] >= 0, mark = near(i), end = used ? null : gone({ ...base, x: mark.x, y: mark.y, z: 0.3 });
    things.push({ order: i / source.length, source: i, instruction: owner[i], marked: marked.has(i), steps: [arrive[i], memory[i], told[i] ?? end, waiting[i] ?? end, paper[i] ?? end, paper[i] ?? end] });
  });
  for (const { it, n } of chips) {
    const here = chipAt.get(n), home = it.op === 'close' ? null : shelf[it.number - 1], start = gone(here);
    const lands = blockAt.get(n), there = gone({ ...base, x: lands ? lands.x + s4.dx : 0, y: lands ? lands.y + s4.up : 0 });
    things.push({ order: n / first.list.length, instruction: n, steps: [start, start, here, home ? { ...home, z: 0.3, deep: 0.3, colour: SLATE } : gone(here), there, there] });
  }
  bullets.forEach((b, n) => { const before = dots[n].own ? gone(drop(b)) : gone(b); things.push({ order: 0.9, steps: [before, before, before, before, b, b] }); });
  extra.forEach((_, i) => { const end = added[i], high = end && { ...drop(end, 7), w: end.w + 0.3, deep: 0.3, colour: RUST, solid: 1 }; if (end) things.push({ order: i / extra.length, late: true, steps: [gone(high), gone(high), gone(high), gone(high), gone(high), end] }); });
  shelf.forEach((s) => things.push({ order: 0, fixed: true, steps: [gone(s), gone(s), gone(s), s, gone(s), gone(s)] }));

  // One table for every step. It only changes its size, so the eye can stay on the letters.
  const sizes = [s0, s1, s2, s3, s4, s4];
  const slab = ({ w, h }, pad, colour, deep = 0.2) => ({ ...base, x: 0, y: 0, z: -deep, w: w + pad * 2, h: h + pad * 2, deep, round: 1.1, colour });
  const table = [{ order: 0, steps: sizes.map((s, i) => slab(s, i === 1 ? 1.7 : 1.5, i > 3 ? WHITE : STONE, i > 3 ? 0.5 : 0.2)) }];
  const cover = { ...base, x: 0, y: 0, z: 0, w: s1.w + 1.1, h: s1.h + 1.1, deep: 2, round: 0.8, colour: [0.55, 0.6, 0.66], solid: 0.09 }, off = { ...cover, z: 4, solid: 0 };
  const glass = [{ order: 1, steps: [off, cover, off, off, off, off] }];
  // Seen straight from above: flat to read, while light, height and shadows stay real.
  const views = sizes.map((s, i) => ({ at: [0, 0, 0], size: { w: s.w + 3, h: s.h + 3, tall: i === 1 ? 2 : 1 }, lift: Math.PI / 2, turn: 0 }));
  return { things, table, glass, views, kept: patch.kept };
}

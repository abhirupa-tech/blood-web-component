// Runs the library's real Blood module and explains what it answers. Nothing on the page is made up.
import { TAGS } from '../../src/shell/builder.ts';
import { Module } from '../../src/shell/memory.ts';

const OPS = ['', 'open', 'close', 'text', 'append', 'void'];
export const ELEMENTS = Object.entries(TAGS).map(([number, [tag, kind]]) => ({ number: +number, tag, kind: kind ?? '' }));

/** Reads a patch: where to resume, and the instructions that follow. */
function decode(bytes) {
  const words = new Uint32Array(bytes.slice().buffer, 0, bytes.length >> 2), start = 5 + words[1], end = start + words[2] * 2;
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(end * 4));
  const list = [];
  let at = 0;
  for (let i = start; i < end; i += 2) {
    const op = OPS[words[i] & 255], number = (words[i] >> 8) & 255;
    list.push({ op, number, tag: TAGS[number]?.[0] ?? '', word: words[i], units: words[i + 1], text: text.slice(at, at += words[i + 1]) });
  }
  return { size: bytes.length, kept: words[5], list };
}

export async function engine() {
  const file = await fetch(new URL('./agentry-ui/md.wasm', import.meta.url)), compiled = await WebAssembly.compile(await file.arrayBuffer());
  const module = new Module(await WebAssembly.instantiate(compiled, {}));
  const append = (session, text) => module.run('wc_md_append', [session], [text], [0], 'wc_md_read', decode);
  const fresh = (use) => { const s = module.call('wc_md_open'); try { return use(s); } finally { module.call('wc_md_free', s); } };
  return {
    imports: WebAssembly.Module.imports(compiled).length,
    /** The whole text at once, and then one more piece on top of it. */
    run: (text, more) => fresh((s) => ({ first: append(s, text), patch: append(s, more), all: fresh((t) => append(t, text + more)) })),
    /** How long one reading takes here, in milliseconds. Browsers blur their clocks, so this is the average of many. */
    time(text) {
      const many = 200, from = performance.now();
      for (let i = 0; i < many; i++) fresh((s) => module.run('wc_md_append', [s], [text], [0], 'wc_md_read', () => 0));
      return (performance.now() - from) / many;
    },
  };
}

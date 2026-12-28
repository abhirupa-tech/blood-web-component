type Fn = (...args: (number | bigint)[]) => number | bigint;
type Exports = Record<string, Fn> & { memory: WebAssembly.Memory; __wasm_call_ctors?: () => void };

const encoder = new TextEncoder();
/** Output buffers above this size are given back after use. */
const KEEP = 1 << 20;

/** One running Blood module. After a crash it is `dead` and must be replaced. */
export class Module {
  dead = false;
  #ex: Exports;
  #out = 0;
  #cap = 0;

  constructor(instance: WebAssembly.Instance) {
    this.#ex = instance.exports as Exports;
    this.#ex.__wasm_call_ctors?.();
  }

  /** Calls an export, marking the module dead if it crashes. */
  call(name: string, ...args: (number | bigint)[]): number | bigint {
    if (this.dead) throw new Error('Module stopped');
    try {
      return this.#ex[name]!(...args);
    } catch (e) {
      this.dead = true;
      throw e;
    }
  }

  /**
   * Calls `name(...before, ...inputs, ...after, out)` and hands the output bytes to `use`. When the
   * output buffer is too small, it grows and `again(...before, out)` fetches the same result. The
   * bytes are only valid inside `use`.
   */
  run<T>(name: string, before: bigint[], inputs: (string | Uint8Array)[], after: number[], again: string, use: (bytes: Uint8Array) => T): T {
    if (!this.#cap) this.#grow(1 << 16);
    let need = Number(this.send(name, before, inputs, [...after, this.#out, this.#cap]));
    if (need > this.#cap) {
      this.#grow(need + (need >> 1));
      need = Number(this.call(again, ...before, this.#out, this.#cap));
    }
    if (need < 0 || need > this.#cap) throw new Error(`${name}: ${need}`);
    try {
      return use(new Uint8Array(this.#ex.memory.buffer, this.#out, need));
    } finally {
      if (!this.dead && this.#cap > KEEP) this.#grow(0);
    }
  }

  /** Copies `inputs` in, calls `name(...before, ...inputs, ...after)` and frees the copies. */
  send(name: string, before: (number | bigint)[], inputs: (string | Uint8Array)[], after: (number | bigint)[]): number | bigint {
    const args = [...before];
    const held: [number, number][] = [];
    try {
      for (const input of inputs) {
        const bytes = typeof input === 'string' ? encoder.encode(input) : input;
        const ptr = this.#alloc(bytes.length);
        held.push([ptr, bytes.length]);
        new Uint8Array(this.#ex.memory.buffer).set(bytes, ptr);
        args.push(ptr, bytes.length);
      }
      return this.call(name, ...args, ...after);
    } finally {
      if (!this.dead) for (const [ptr, len] of held) this.#free(ptr, len);
    }
  }

  #alloc(len: number): number {
    const ptr = Number(this.call('blood_alloc', len || 1, 16)) >>> 0;
    if (!ptr) {
      this.dead = true;
      throw new Error('Out of memory');
    }
    return ptr;
  }

  #free(ptr: number, len: number): void {
    this.call('blood_free', ptr, len || 1);
  }

  #grow(cap: number): void {
    if (this.#cap) this.#free(this.#out, this.#cap);
    this.#out = cap ? this.#alloc(cap) : 0;
    this.#cap = cap;
  }
}

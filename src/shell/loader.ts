import { Module } from './memory.ts';

declare const HASHES: Record<ModuleName, string>;
export type ModuleName = 'md' | 'diff' | 'table';

// Written out in full so bundlers can find and copy each file.
const urls: Record<ModuleName, () => URL | string> = {
  md: () => new URL('./md.wasm', import.meta.url),
  diff: () => new URL('./diff.wasm', import.meta.url),
  table: () => new URL('./table.wasm', import.meta.url),
};
const compiled = new Map<ModuleName, Promise<WebAssembly.Module>>();
const live = new Map<ModuleName, Module>();

/** Load a module from another address. The file is still checked against its built-in hash. */
export function setModuleUrl(name: ModuleName, url: URL | string): void {
  urls[name] = () => url;
}

/** The running instance, if there is one. */
export function current(name: ModuleName): Module | undefined {
  const m = live.get(name);
  return m && !m.dead ? m : undefined;
}

/** Downloads, checks and starts a module once. A failed download can be tried again. */
export async function loadModule(name: ModuleName): Promise<Module> {
  let ready = compiled.get(name);
  if (!ready) {
    ready = fetch(urls[name](), { integrity: HASHES[name], credentials: 'same-origin' })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((b) => WebAssembly.compile(b));
    compiled.set(name, ready);
    ready.catch(() => compiled.delete(name));
  }
  const module = await ready;
  const running = current(name);
  if (running) return running;
  // No imports: the module has no way to reach the page or the network.
  const instance = new Module(await WebAssembly.instantiate(module, {}));
  const other = current(name);
  if (other) return other;
  live.set(name, instance);
  return instance;
}

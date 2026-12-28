// Shared by every element: a contained shadow root, one stylesheet and safe registration.

const BASE = `
:host { display: block; contain: content; overflow-wrap: anywhere; font: inherit; color: inherit;
  --_line: var(--blood-border, color-mix(in srgb, currentColor 18%, transparent));
  --_soft: var(--blood-surface, color-mix(in srgb, currentColor 6%, transparent));
  --_quiet: var(--blood-muted, color-mix(in srgb, currentColor 72%, transparent));
  --_accent: var(--blood-accent, LinkText);
  --_radius: var(--blood-radius, 6px);
  --_mono: var(--blood-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); }
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--_accent); outline-offset: 2px; }
button { font: inherit; color: inherit; background: none; border: 1px solid var(--_line); border-radius: var(--_radius); padding: .3em .8em; min-block-size: 24px; cursor: pointer; }
button:hover { background: var(--_soft); }
.notice { margin: .5em 0; padding: .4em .7em; border-inline-start: 3px solid currentColor; background: var(--_soft); }
.source { white-space: pre-wrap; margin: 0; font: inherit; }
@media (prefers-reduced-motion: no-preference) { :host { scroll-behavior: smooth; } }
`;

const sheets = new Map<string, CSSStyleSheet>();
function sheet(css: string): CSSStyleSheet {
  let s = sheets.get(css);
  if (!s) {
    s = new CSSStyleSheet();
    s.replaceSync(css);
    sheets.set(css, s);
  }
  return s;
}

// Lets the package be imported where there is no page, such as during server rendering.
const Base = (globalThis.HTMLElement ?? class {}) as { new (): HTMLElement; prototype: HTMLElement };

export class BloodElement extends Base {
  protected readonly view: ShadowRoot;

  constructor(css: string) {
    super();
    this.view = this.attachShadow({ mode: 'open' });
    this.view.adoptedStyleSheets = [sheet(BASE), sheet(css)];
  }

  protected emit<T>(name: string, detail: T, cancelable = false): boolean {
    return this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true, cancelable }));
  }

  /** Applies values set before the element's code had loaded. */
  protected upgrade(...names: string[]): void {
    for (const name of names) {
      if (!Object.hasOwn(this, name)) continue;
      const value = (this as Record<string, unknown>)[name];
      delete (this as Record<string, unknown>)[name];
      (this as Record<string, unknown>)[name] = value;
    }
  }
}

export function define(name: string, cls: CustomElementConstructor): void {
  if (globalThis.customElements && !customElements.get(name)) customElements.define(name, cls);
}

/** Creates an element with attributes and children. Text is always text. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  (el as HTMLElement).append(...children);
  return el;
}

/** Runs before the next paint, or soon if the page is in the background, where frames stop. */
export function nextFrame(run: () => void): void {
  if (document.hidden) setTimeout(run, 50);
  else requestAnimationFrame(run);
}

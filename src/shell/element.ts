// Shared by every element: a contained shadow root, one stylesheet and safe registration.

const BASE = `
:host { display: block; contain: content; overflow-wrap: anywhere; font: inherit; color: inherit;
  /* One accent sets the mood: cards, links and selection are all mixed from it. */
  --_seed: var(--blood-accent, light-dark(#1c1b1f, #e6e1e5));
  /* Lightness is limited, so text and fills stay readable whatever accent is chosen. */
  --_accent: light-dark(oklch(from var(--_seed) min(l, .5) c h), oklch(from var(--_seed) max(l, .8) c h));
  --_on-accent: light-dark(#fff, #141316);
  --_card: var(--blood-background, light-dark(color-mix(in oklab, var(--_seed) 4%, #fff), color-mix(in oklab, var(--_seed) 7%, #121214)));
  --_ink: var(--blood-text, light-dark(#1c1b1f, #e6e1e5));
  --_line: var(--blood-border, color-mix(in srgb, currentColor 12%, transparent));
  --_soft: var(--blood-surface, color-mix(in srgb, currentColor 6%, transparent));
  --_quiet: var(--blood-muted, color-mix(in srgb, currentColor 72%, transparent));
  --_danger: var(--blood-danger, light-dark(#a40e26, #ffb4ab));
  --_radius: var(--blood-radius, 16px);
  --_inner: calc(var(--_radius) * .625); --_small: calc(var(--_radius) * .375);
  --_pill: calc(var(--_radius) * 10); /* square corners when the radius is 0 */
  --_space: var(--blood-space, 1em);
  --_mono: var(--blood-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); }
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--_accent); outline-offset: 2px; }
button { font: inherit; font-size: .9em; font-weight: 500; color: inherit; background: var(--_soft); border: 1px solid transparent; border-radius: var(--_pill); padding: .3em 1em; min-block-size: 24px; cursor: pointer; }
button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 14%, transparent); }
button:active:not(:disabled) { background: color-mix(in srgb, currentColor 20%, transparent); }
textarea, select, input:not([type=radio], [type=checkbox]) { font: inherit; color: inherit; background: var(--_soft); border: 1px solid color-mix(in srgb, currentColor 55%, transparent); border-radius: var(--_inner); padding: .5em .8em; }
option { color: var(--_ink); background: var(--_card); }
input { accent-color: var(--_accent); }
summary { border-radius: var(--_small); }
.notice { margin: .5em 0; padding: .5em .8em; border-radius: var(--_inner); background: var(--_soft); }
.source { white-space: pre-wrap; margin: 0; font: inherit; }
@media (prefers-reduced-motion: no-preference) { :host { scroll-behavior: smooth; } button, summary { transition: background-color .15s cubic-bezier(.2, 0, 0, 1); } }
@media (forced-colors: active) { button { border-color: ButtonBorder; } }
`;

/** The filled, rounded container that most elements sit in. It sets its own text colour, so it reads well on any page. */
export const cardCss = `
:host { color: var(--_ink); background: var(--_card); border: 1px solid var(--blood-border, transparent); border-radius: var(--_radius); box-shadow: var(--blood-shadow, none); }
@media (forced-colors: active) { :host { border-color: CanvasText; } }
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

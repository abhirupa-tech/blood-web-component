// Shared by every element: a contained shadow root, one stylesheet and safe registration.

const BASE = `
:host { display: block; contain: content; overflow-wrap: anywhere; font: inherit; color: inherit;
  /* Quiet by default: one ink, one thin line, one faint fill. The accent is only for links, focus and selection. */
  --_seed: var(--agentry-accent, light-dark(#0f0f0f, #ededed));
  /* Lightness is limited, so text and fills stay readable whatever accent is chosen. */
  --_accent: light-dark(oklch(from var(--_seed) min(l, .5) c h), oklch(from var(--_seed) max(l, .8) c h));
  --_on-accent: light-dark(#fff, #141316);
  --_card: var(--agentry-background, light-dark(#fff, #111113));
  --_ink: var(--agentry-text, light-dark(#0f0f0f, #ededed));
  --_line: var(--agentry-border, color-mix(in srgb, currentColor 10%, transparent));
  --_soft: var(--agentry-surface, color-mix(in srgb, currentColor 5%, transparent));
  --_quiet: var(--agentry-muted, color-mix(in srgb, currentColor 68%, transparent));
  --_danger: var(--agentry-danger, light-dark(#c01c1c, #ff9b94));
  --_ok: var(--agentry-success, light-dark(#157a3b, #5fd98a)); --_warn: var(--agentry-warning, light-dark(#a34a05, #f5b942));
  --_radius: var(--agentry-radius, 16px);
  --_inner: calc(var(--_radius) * .75); --_small: calc(var(--_radius) * .375);
  --_pill: calc(var(--_radius) * 10); /* square corners when the radius is 0 */
  --_space: var(--agentry-space, 1em);
  --_mono: var(--agentry-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); }
:host([hidden]) { display: none; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--_accent); outline-offset: 2px; }
button { font: inherit; font-weight: 500; color: inherit; background: none; border: 1px solid color-mix(in srgb, currentColor 17%, transparent); border-radius: var(--_pill); padding: .3em 1em; min-block-size: 24px; cursor: pointer; }
button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 6%, transparent); }
button:active:not(:disabled) { background: color-mix(in srgb, currentColor 12%, transparent); }
textarea, select, input:not([type=radio], [type=checkbox]) { font: inherit; color: inherit; background: none; border: 1px solid color-mix(in srgb, currentColor 50%, transparent); border-radius: var(--_inner); padding: .5em .8em; }
option { color: var(--_ink); background: var(--_card); }
input { accent-color: var(--_accent); }
summary { border-radius: var(--_small); }
.notice { margin: .5em 0; font-size: .8125em; color: var(--_quiet); }
/* Read aloud, but not shown. */
.sr { position: absolute; inline-size: 1px; block-size: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }
@media (prefers-reduced-motion: no-preference) { :host { scroll-behavior: smooth; } button, summary { transition: background-color .15s cubic-bezier(.2, 0, 0, 1); } }
@media (forced-colors: active) { button { border-color: ButtonBorder; } }
`;

/** The outlined container for elements that need an edge. It sets its own text colour, so it reads well on any page. */
export const cardCss = `
:host { font-size: .8125em; line-height: 1.45; color: var(--_ink); background: var(--_card); border: 1px solid var(--_line); border-radius: var(--_radius); box-shadow: var(--agentry-shadow, none); }
@media (forced-colors: active) { :host { border-color: CanvasText; } }
`;

/** A small tinted label for a state. Its colour comes from `--_tone`. */
export const pillCss = `
.pill { flex: none; padding: .3em .8em; font-size: .846em; font-weight: 500; line-height: 1.25; letter-spacing: .04em; text-transform: uppercase; border-radius: var(--_pill); color: var(--_tone); background: color-mix(in srgb, var(--_tone) 8%, transparent); }
.pill::before { content: ''; display: inline-block; inline-size: .55em; block-size: .55em; margin-inline-end: .55em; vertical-align: .08em; border-radius: 50%; background: currentColor; }
@media (forced-colors: active) { .pill { border: 1px solid; } }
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

export class AgentryElement extends Base {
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

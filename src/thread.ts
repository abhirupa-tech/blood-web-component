import { AgentryElement, define, h } from './shell/element.ts';
import { Spring, still } from './shell/flow.ts';
import { icon, iconCss } from './shell/icon.ts';

const css = `
${iconCss}:host { display: flex; flex-direction: column; flex: 1 1 auto; min-block-size: 0; }
.scroll { flex: 1 1 auto; min-block-size: 0; overflow: hidden auto; overscroll-behavior: contain; }
.scroll:focus-visible { outline-offset: -2px; }
.list { padding: .25em; }
::slotted(:not(:first-child)) { margin-block-start: calc(var(--_space) * 1.5); }
::slotted(agentry-suggestions:not(:first-child)) { margin-block-start: calc(var(--_space) * .75); } /* close to the message they answer */
.latest { position: absolute; inset-block-end: .75em; inset-inline: 0; margin-inline: auto; inline-size: fit-content; display: flex; align-items: center; gap: .4em; font-size: .8125em; color: var(--_ink); background: var(--_card); box-shadow: 0 1px 2px rgb(0 0 0 / .1), 0 4px 14px rgb(0 0 0 / .1); }
.latest:hover:not(:disabled) { background: color-mix(in srgb, var(--_ink) 6%, var(--_card)); }
`;
/** Closer to the end than this counts as reading along, in pixels. */
const NEAR = 24;
/** How hard the spring that follows new text pulls, per second. */
const PULL = 16;

/** A scrolling conversation. Give it a height, or put it in a column with one. */
export class AgentryThread extends AgentryElement {
  #list = h('div', { class: 'list' }, h('slot'));
  #scroll = h('div', { class: 'scroll', part: 'scroll', role: 'region', tabindex: '0', 'aria-label': 'Conversation' }, this.#list);
  #latest = h('button', { class: 'latest', part: 'latest', type: 'button', hidden: '' }, icon('M12 5v14m-6-6 6 6 6-6'), 'Jump to latest');
  #following = true;
  #last = 0;
  #sizes: ResizeObserver | null = null;
  #glide = new Spring();
  #gliding = 0; // the time of the last step, while it moves

  constructor() {
    super(css);
    this.view.append(this.#scroll, this.#latest);
    this.#scroll.addEventListener('scroll', () => this.#onScroll(), { passive: true });
    this.#latest.addEventListener('click', () => {
      this.#scroll.focus({ preventScroll: true }); // the button is about to go
      this.scrollToLatest();
    });
  }

  connectedCallback(): void {
    this.upgrade('label');
    this.#last = 0; // moving an element in the page resets its scrolling
    this.#sizes = new ResizeObserver(() => this.#onResize());
    this.#sizes.observe(this.#list);
    this.#sizes.observe(this.#scroll);
  }
  disconnectedCallback(): void { this.#sizes?.disconnect(); }

  /** The conversation's name for screen readers. */
  get label(): string { return this.#scroll.getAttribute('aria-label')!; }
  set label(label: string) { this.#scroll.setAttribute('aria-label', String(label || 'Conversation')); }

  /** Whether new text is being followed. False while the reader looks at something earlier. */
  get following(): boolean { return this.#following; }

  /** Goes to the end and follows new text again. Call it when the person sends a message. */
  scrollToLatest(): void {
    this.#follow(true);
    this.#scroll.scrollTo({ top: this.#scroll.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  /** Moves the keyboard to the conversation, where the arrow keys scroll. */
  override focus(options?: FocusOptions): void { this.#scroll.focus(options); }

  #left(): number { return this.#scroll.scrollHeight - this.#scroll.clientHeight - this.#scroll.scrollTop; }

  #follow(following: boolean): void { this.#following = following; this.#latest.hidden = following; }

  #onScroll(): void {
    const top = this.#scroll.scrollTop, left = this.#left();
    // Only a move up is the reader's choice. New text makes the end further away without one.
    if (left <= 1 || (top > this.#last && left < NEAR)) this.#follow(true);
    else if (top < this.#last) this.#follow(false);
    this.#last = top;
  }

  #onResize(): void {
    this.#onScroll(); // the reader may have moved in this same frame, before its scroll event
    if (this.#following && !this.#gliding) {
      // A line or two glides in. A whole screen of text is simply there.
      if (still() || this.#left() > this.#scroll.clientHeight / 2) this.#scroll.scrollTop = this.#scroll.scrollHeight;
      else if (this.#left() > 1) { this.#glide.rest(this.#scroll.scrollTop); this.#gliding = performance.now(); requestAnimationFrame(() => this.#step()); }
    }
    this.#last = this.#scroll.scrollTop;
  }

  #step(): void {
    this.#onScroll(); // the reader may have moved
    if (!this.#following || !this.isConnected) { this.#gliding = 0; return; }
    const now = performance.now(), end = this.#scroll.scrollHeight - this.#scroll.clientHeight;
    const at = this.#glide.move(end, PULL, Math.min((now - this.#gliding) / 1000, 0.1));
    const done = still() || end - at < 0.5 || end - at > this.#scroll.clientHeight;
    this.#scroll.scrollTop = done ? end : at;
    this.#last = this.#scroll.scrollTop;
    this.#gliding = done ? 0 : now;
    if (!done) requestAnimationFrame(() => this.#step());
  }
}

define('agentry-thread', AgentryThread);

declare global {
  interface HTMLElementTagNameMap { 'agentry-thread': AgentryThread }
}

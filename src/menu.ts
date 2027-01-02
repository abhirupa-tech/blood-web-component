import { AgentryElement, define, h } from './shell/element.ts';
import { icon, iconCss } from './shell/icon.ts';

const ICONS = {
  files: 'm20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L14.5 7',
  commands: 'M15 5 9 19', camera: 'M4 8h3l1.5-2.5h7L17 8h3v11H4ZM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12m4.5 10.5L20 20', globe: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M4 12h16M12 4c5 5 5 11 0 16-5-5-5-11 0-16',
  plugin: 'M9 4v4m6-4v4M6 8h12v3a6 6 0 0 1-12 0Zm6 9v3', text: 'M5 7h14M5 12h14M5 17h8', star: 'm12 4 2.4 5 5.6.7-4 3.9 1 5.4-5-2.7-5 2.7 1-5.4-4-3.9 5.6-.7Z',
};
/** One line of the menu. `hint` is a short word at its end, such as a shortcut. With `checked`, picking it turns it on or off. */
export interface MenuItem { id: string; label: string; note?: string; hint?: string; icon?: keyof typeof ICONS; checked?: boolean; disabled?: boolean }

const css = `
${iconCss}:host { inline-size: fit-content; contain: none; }
.plus { display: grid; place-items: center; inline-size: 2.125em; block-size: 2.125em; padding: 0; border-color: transparent; }
.plus[aria-expanded=true] { background: var(--_soft); }
[popover] { position: fixed; inset: auto; margin: 0; padding: .375em; min-inline-size: 15em; max-inline-size: min(24em, calc(100vw - 16px)); overflow: hidden auto; font-size: .875em; line-height: 1.4; color: var(--_ink); background: var(--_card); border: 1px solid var(--_line); border-radius: var(--_radius); box-shadow: var(--agentry-shadow, 0 12px 32px -12px rgb(0 0 0 / .22)); }
.item { display: flex; align-items: center; gap: .75em; inline-size: 100%; padding: .5em .75em; border: 0; border-radius: var(--_inner); text-align: start; font-weight: 400; }
.item:focus-visible { outline-offset: -2px; }
.item.at { background: var(--_soft); }
.item[aria-disabled=true] { color: var(--_quiet); cursor: default; background: none; }
.words { flex: 1; min-inline-size: 0; } .note { display: block; font-size: .9em; color: var(--_quiet); }
.hint { flex: none; font-size: .85em; color: var(--_quiet); }
.icon { color: var(--_quiet); }
@media (pointer: coarse) { .plus { inline-size: 2.75em; block-size: 2.75em; } .item { min-block-size: 44px; } }
@media (prefers-reduced-motion: no-preference) {
  .plus .icon { transition: transform .25s cubic-bezier(.3, 1.4, .5, 1); } .plus[aria-expanded=true] .icon { transform: rotate(45deg); }
  [popover]:popover-open { animation: rise .16s cubic-bezier(.2, 0, 0, 1); } @keyframes rise { from { opacity: 0; transform: translateY(4px); } }
}
@media (forced-colors: active) { .item.at { outline: 2px solid Highlight; outline-offset: -2px; } }
`;

/** A plus button with a menu you fill. It does nothing by itself: your app listens for `agentry-pick`. */
export class AgentryMenu extends AgentryElement {
  #button = h('button', { class: 'plus', type: 'button', part: 'button', 'aria-label': 'Add', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('M12 5v14M5 12h14'));
  #list = h('div', { part: 'menu', role: 'menu', popover: 'manual', 'aria-label': 'Add' });
  #items: readonly MenuItem[] = [];
  #anchor: Element = this.#button;
  #open = false;
  #at = -1; // the marked line while the focus is elsewhere
  #timer = 0;
  #gone: AbortController | null = null; // ends what is listened for while open

  constructor() {
    super(css);
    this.view.append(this.#button, this.#list);
    let hovered = false;
    this.#button.addEventListener('click', () => {
      // Hovering has already opened it, so the first click keeps it.
      if (this.#open && !hovered) this.hide(); else this.show();
      hovered = false;
    });
    this.addEventListener('pointerenter', (e) => {
      clearTimeout(this.#timer);
      if (e.pointerType === 'mouse' && !this.#open) this.#timer = setTimeout(() => { hovered = true; this.show({ focus: false }); }, 120);
    });
    this.addEventListener('pointerleave', () => {
      clearTimeout(this.#timer);
      if (hovered) this.#timer = setTimeout(() => { if (hovered && !this.view.activeElement?.closest('.item')) { hovered = false; this.hide(); } }, 300);
    });
    this.#list.addEventListener('pointerdown', (e) => { if (this.#at >= 0) e.preventDefault(); }); // the focus stays where the person types
    this.#list.addEventListener('keydown', (e) => this.#onKey(e));
    this.addEventListener('focusout', (e) => { if (e.relatedTarget && !this.contains(e.relatedTarget as Node) && this.#at < 0) this.hide(); });
  }

  connectedCallback(): void { this.upgrade('items', 'label', 'open'); if (this.#open) { this.#open = false; this.show({ focus: false }); } }
  disconnectedCallback(): void { clearTimeout(this.#timer); this.hide(); }

  /** The lines of the menu. The element hides when there are none. */
  get items(): readonly MenuItem[] { return this.#items; }
  set items(items: readonly MenuItem[]) {
    this.#items = (items ?? []).map((i) => ({ ...i }));
    this.hidden = !this.#items.length;
    if (!this.#items.length) this.hide();
    this.#list.replaceChildren(...this.#items.map((item, i) => {
      const line = h('button', { class: 'item', part: 'item', type: 'button', tabindex: '-1', role: item.checked === undefined ? 'menuitem' : 'menuitemcheckbox' });
      const path = Object.hasOwn(ICONS, item.icon ?? '') ? ICONS[item.icon!] : '';
      if (path) line.append(icon(path));
      line.append(h('span', { class: 'words' }, String(item.label), ...(item.note ? [h('span', { class: 'note' }, String(item.note))] : [])));
      if (item.hint) line.append(h('span', { class: 'hint' }, String(item.hint)));
      if (item.checked !== undefined) { line.ariaChecked = String(!!item.checked); if (item.checked) line.append(icon('m5 12 5 5 9-10')); }
      if (item.disabled) line.ariaDisabled = 'true';
      line.addEventListener('click', () => this.#choose(i));
      return line;
    }));
    if (this.#at >= 0) this.#mark(0);
    if (this.#open) this.#place();
  }

  /** The button's name for screen readers. */
  get label(): string { return this.#button.ariaLabel!; }
  set label(label: string) { this.#button.ariaLabel = this.#list.ariaLabel = String(label || 'Add'); }

  get open(): boolean { return this.#open; }
  set open(open: boolean) { if (!this.isConnected) this.#open = !!open; else if (open) this.show({ focus: false }); else this.hide(); }

  /**
   * Opens the menu and puts the focus in it. With `focus: false` the focus stays where it is, for a field that
   * shows the menu while someone types: mark a line with `move` and pick it with `pick`.
   */
  show({ focus = true, mark = false, anchor = this.#button }: { focus?: boolean; mark?: boolean; anchor?: Element } = {}): void {
    if (!this.isConnected || !this.#items.length) return;
    this.#anchor = anchor;
    if (!this.#open) {
      this.#open = true;
      this.#list.showPopover();
      this.#button.ariaExpanded = 'true';
      const { signal } = (this.#gone = new AbortController());
      const outside = (e: Event) => { const path = e.composedPath(); if (!path.includes(this) && !(this.#at >= 0 && path.includes(this.#anchor))) this.hide(); };
      document.addEventListener('pointerdown', outside, { signal, capture: true });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); this.#close(); } }, { signal });
      for (const name of ['scroll', 'resize']) addEventListener(name, (e) => { if (e.target !== this.#list) this.#place(); }, { signal, capture: true, passive: true });
    }
    this.#place();
    this.#mark(mark ? 0 : -1);
    if (focus) this.#lines()[0]!.focus();
  }

  hide(): void {
    if (!this.#open) return;
    this.#open = false;
    this.#at = -1;
    this.#gone?.abort();
    if (this.#list.matches(':popover-open')) this.#list.hidePopover();
    this.#button.ariaExpanded = 'false';
  }

  /** Marks the next line, or the one before with -1, and returns it. For a field that keeps the focus. */
  move(by: number): MenuItem | undefined {
    const n = this.#items.length;
    if (n) this.#mark((Math.max(this.#at, by > 0 ? -1 : 0) + by + n) % n);
    return this.#items[this.#at];
  }

  /** Picks the marked line. */
  pick(): void { if (this.#at >= 0) this.#choose(this.#at); }

  override focus(options?: FocusOptions): void { this.#button.focus(options); }

  #lines(): HTMLElement[] { return [...this.#list.children] as HTMLElement[]; }

  #mark(at: number): void {
    this.#at = Math.min(at, this.#items.length - 1);
    this.#lines().forEach((line, i) => line.classList.toggle('at', i === this.#at));
    this.#lines()[this.#at]?.scrollIntoView({ block: 'nearest' });
  }

  #close(): void { const inside = !!this.view.activeElement; this.hide(); if (inside) this.#button.focus(); }

  #choose(i: number): void {
    const item = this.#items[i];
    if (!item || item.disabled) return;
    const on = item.checked === undefined ? {} : { checked: !item.checked };
    this.#close();
    if (item.checked !== undefined) this.items = this.#items.map((x) => (x === item ? { ...x, ...on } : x));
    this.emit('agentry-pick', { id: item.id, ...on });
  }

  #onKey(e: KeyboardEvent): void {
    const lines = this.#lines(), now = lines.indexOf(this.view.activeElement as HTMLElement), n = lines.length;
    let to = -1;
    if (e.key === 'ArrowDown') to = (now + 1) % n;
    else if (e.key === 'ArrowUp') to = (now - 1 + n) % n;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = n - 1;
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) to = [...lines.keys()].map((i) => (now + 1 + i) % n).find((i) => this.#items[i]!.label.toLowerCase().startsWith(e.key.toLowerCase())) ?? -1;
    if (to < 0) return;
    e.preventDefault();
    lines[to]!.focus();
  }

  /** Above the button if there is room, as chat inputs sit at the bottom. */
  #place(): void {
    const style = this.#list.style, gap = 8, by = this.#anchor.getBoundingClientRect();
    style.maxBlockSize = '';
    const { offsetWidth: wide, offsetHeight: tall } = this.#list, over = by.top - gap * 2, under = innerHeight - by.bottom - gap * 2;
    const up = over >= tall || over >= under, height = Math.min(tall, Math.max(up ? over : under, 80));
    style.maxBlockSize = `${height}px`;
    style.top = `${up ? by.top - gap - height : by.bottom + gap}px`;
    const start = getComputedStyle(this).direction === 'rtl' ? by.right - wide : by.left;
    style.left = `${Math.max(gap, Math.min(start, document.documentElement.clientWidth - wide - gap))}px`;
  }
}

define('agentry-menu', AgentryMenu);

declare global {
  interface HTMLElementTagNameMap { 'agentry-menu': AgentryMenu }
}

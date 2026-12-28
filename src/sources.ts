import { AgentryElement, define, h } from './shell/element.ts';
import { activateLink, watchLinks } from './shell/links.ts';
import type { UrlPolicy } from './shell/policy.ts';

export interface Source {
  /** What the marker holds: `1` for `[1]`. Letters, digits, `-` and `_`. */
  id: string;
  title: string;
  url: string;
}

const SHOWN = 4;

const css = `
:host { font-size: .8125em; line-height: 1.3; }
ol { list-style: none; display: flex; flex-wrap: wrap; gap: calc(var(--_space) * .4); margin: 0; padding: 0; }
li { max-inline-size: 100%; min-inline-size: 0; }
.pill, .more { display: inline-flex; align-items: center; gap: .5em; max-inline-size: 100%; min-block-size: 2.3em; margin: 0; padding: .3em .9em; font-weight: 400; color: inherit; text-decoration: none; background: var(--_soft); border: 0; border-radius: min(var(--_pill), 1.15em); }
.pill { padding-inline-start: .45em; }
/* The page edge would cut off an outline drawn outside the pill. */
.pill:focus-visible, .more:focus-visible { outline-offset: -2px; }
.id { flex: none; min-inline-size: 1.8em; padding-inline: .45em; font-size: .846em; font-weight: 500; line-height: 1.8; text-align: center; color: var(--_ink); background: var(--_card); border-radius: var(--_pill); font-variant-numeric: tabular-nums; }
.title { flex-shrink: 1000; min-inline-size: 3em; max-inline-size: 24ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
/* Never shortened: the end of a host is the part that says whose site it is. */
.host { min-inline-size: 0; color: var(--_quiet); }
.more { color: var(--_quiet); }
a.pill:hover, .more:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
.blocked { background: none; box-shadow: inset 0 0 0 1px var(--_line); } .blocked .title { font-weight: 400; color: var(--_quiet); }
.current .pill { color: var(--_on-accent); background: var(--_accent); } .current .host, .current .title { color: inherit; }
.current .pill:focus-visible { outline-color: var(--_on-accent); outline-offset: -4px; }
@media (prefers-reduced-motion: no-preference) { .pill { transition: background-color .15s cubic-bezier(.2, 0, 0, 1); } }
@media (forced-colors: active) { .pill, .more { border: 1px solid; } .current .pill { border: 3px solid Highlight; } }
`;

/** Shows the sources behind a reply as pills, each with its title and real website. */
export class AgentrySources extends AgentryElement {
  #list = h('ol', { part: 'list', 'aria-labelledby': 'heading' });
  #open = false;
  #sources: readonly Source[] = [];
  #policy: UrlPolicy = {};

  constructor() {
    super(css);
    this.view.append(h('h2', { class: 'sr', id: 'heading' }, 'Sources'), this.#list);
    watchLinks(this.view, (d) => this.emit('agentry-link', d, true));
  }

  connectedCallback(): void { this.upgrade('urlPolicy', 'sources'); this.#render(); }

  get sources(): readonly Source[] { return this.#sources; }
  set sources(list: readonly Source[]) { this.#sources = [...(list ?? [])]; this.#render(); }

  get urlPolicy(): UrlPolicy { return this.#policy; }
  set urlPolicy(policy: UrlPolicy) { this.#policy = structuredClone(policy ?? {}); this.#render(); }

  /** Highlights and focuses one source, for example after an `agentry-cite` event. */
  show(id: string): void {
    const items = [...this.#list.children] as HTMLElement[];
    if (items.find((li) => li.dataset.id === id)?.hidden) this.#unfold();
    for (const li of items) {
      const on = li.dataset.id === id;
      li.classList.toggle('current', on);
      if (on) (li.firstElementChild as HTMLElement).focus(); // also scrolls it into view
    }
  }

  /** Shows the folded sources, and returns the first of them. */
  #unfold(): HTMLElement | null {
    this.#open = true;
    const folded = [...this.#list.querySelectorAll<HTMLElement>('li[hidden]')];
    for (const li of folded) li.hidden = false;
    this.#list.querySelector('.more')?.parentElement!.remove();
    return folded[0] ?? null;
  }

  #render(): void {
    const all = this.#sources;
    this.hidden = !all.length;
    if (!all.length) this.#open = false; // a new reply starts folded
    const folds = !this.#open && all.length > SHOWN + 1; // "1 more" would take as much room as the pill
    this.#list.replaceChildren(...all.map(({ id, title, url }, i) => {
      const a = h('a', { part: 'pill' });
      const { ok, host } = activateLink(a, url, '', this.#policy);
      delete a.dataset.host; // shown in the pill instead
      a.classList.add('pill');
      if (!ok) { a.tabIndex = -1; this.emit('agentry-blocked', { kind: 'link', host }); }
      const site = ok ? host : 'Link blocked';
      a.title = [title, ok ? url : `Link not available (${host})`].filter(Boolean).join('\n');
      a.append(h('span', { class: 'id' }, id), ' ', h('span', { class: 'title' }, title || (ok ? 'Untitled' : host)), ' ', h('span', { class: 'host', dir: 'ltr' }, site));
      const li = h('li', { 'data-id': id }, a);
      li.hidden = folds && i >= SHOWN;
      return li;
    }));
    if (!folds) return;
    const more = h('button', { class: 'more', type: 'button', part: 'more', 'aria-label': `Show ${all.length - SHOWN} more sources` }, `${all.length - SHOWN} more`);
    more.addEventListener('click', () => (this.#unfold()?.firstElementChild as HTMLElement | undefined)?.focus());
    this.#list.append(h('li', {}, more));
  }
}

define('agentry-sources', AgentrySources);

declare global {
  interface HTMLElementTagNameMap { 'agentry-sources': AgentrySources }
}

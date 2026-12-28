import { BloodElement, define, h } from './shell/element.ts';
import { activateLink, linkCss, watchLinks } from './shell/links.ts';
import type { UrlPolicy } from './shell/policy.ts';

export interface Source {
  /** What the marker holds: `1` for `[1]`. Letters, digits, `-` and `_`. */
  id: string;
  title: string;
  url: string;
}

const css = `
h2 { margin: 0 0 .5em; font-size: .82em; font-weight: 500; color: var(--_quiet); }
ol { list-style: none; margin: 0; padding: 0; display: grid; gap: .4em; }
li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .8em; align-items: center; padding: calc(var(--_space) * .6) calc(var(--_space) * .9); color: var(--_ink); background: var(--_card); border-radius: var(--_inner); }
li:target, li.current { outline: 2px solid var(--_accent); outline-offset: -2px; }
.id { min-inline-size: 1.9em; padding: .1em .45em; font-size: .82em; text-align: center; border-radius: 2em; background: var(--_soft); }
.address { display: block; font-size: .85em; color: var(--_quiet); }
${linkCss}
`;

/** Lists the sources behind a reply, with their real addresses. */
export class BloodSources extends BloodElement {
  #list = h('ol', { part: 'list' });
  #sources: readonly Source[] = [];
  #policy: UrlPolicy = {};

  constructor() {
    super(css);
    this.view.append(h('h2', { part: 'heading', id: 'heading' }, 'Sources'), this.#list);
    this.#list.setAttribute('aria-labelledby', 'heading');
    watchLinks(this.view, (d) => this.emit('blood-link', d, true));
  }

  connectedCallback(): void { this.upgrade('urlPolicy', 'sources'); this.#render(); }

  get sources(): readonly Source[] { return this.#sources; }
  set sources(list: readonly Source[]) { this.#sources = [...(list ?? [])]; this.#render(); }

  get urlPolicy(): UrlPolicy { return this.#policy; }
  set urlPolicy(policy: UrlPolicy) { this.#policy = structuredClone(policy ?? {}); this.#render(); }

  /** Highlights and focuses one source, for example after a `blood-cite` event. */
  show(id: string): void {
    for (const li of this.#list.children) {
      const on = (li as HTMLElement).dataset.id === id;
      li.classList.toggle('current', on);
      if (on) { li.scrollIntoView({ block: 'nearest' }); (li as HTMLElement).focus(); }
    }
  }

  #render(): void {
    this.hidden = !this.#sources.length;
    this.#list.replaceChildren(...this.#sources.map(({ id, title, url }) => {
      const a = h('a', {}, title || url);
      const { ok, host } = activateLink(a, url, '', this.#policy);
      delete a.dataset.host; // the full address is shown below instead
      if (!ok) this.emit('blood-blocked', { kind: 'link', host });
      return h('li', { tabindex: '-1', 'data-id': id },
        h('span', { class: 'id' }, id),
        h('span', {}, a, h('span', { class: 'address' }, ok ? url : `Link not available (${host})`)));
    }));
  }
}

define('blood-sources', BloodSources);

declare global {
  interface HTMLElementTagNameMap { 'blood-sources': BloodSources }
}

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
:host { font-size: .8125em; line-height: 1.45; }
h2 { margin: 0 0 .4em; font-size: .846em; font-weight: 500; letter-spacing: .04em; text-transform: uppercase; color: var(--_quiet); }
ol { list-style: none; margin: 0; padding: 0; }
li { display: flex; gap: .75em; align-items: baseline; padding-block: calc(var(--_space) * .6); } li + li { border-block-start: 1px solid var(--_line); }
li > :last-child { min-inline-size: 0; }
li:target, li.current { background: var(--_soft); border-radius: var(--_small); outline: 1px solid var(--_accent); }
.id { flex: none; min-inline-size: 1.8em; padding-inline: .5em; font-size: .846em; font-weight: 500; line-height: 1.65; text-align: center; color: var(--_quiet); background: var(--_soft); border-radius: var(--_pill); font-variant-numeric: tabular-nums; }
a { font-weight: 500; } .address { display: block; margin-block-start: .1em; color: var(--_quiet); }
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

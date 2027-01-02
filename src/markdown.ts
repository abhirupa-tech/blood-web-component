import { Builder, type Pending } from './shell/builder.ts';
import { AgentryElement, define, h, nextFrame } from './shell/element.ts';
import { Fade, Spring, still, wordEnd } from './shell/flow.ts';
import { activateLink, linkCss, watchLinks } from './shell/links.ts';
import { current, loadModule } from './shell/loader.ts';
import type { Module } from './shell/memory.ts';
import { checkUrl, type UrlPolicy } from './shell/policy.ts';
import type { Source } from './sources.ts';

export type { UrlPolicy } from './shell/policy.ts';
export { setModuleUrl } from './shell/loader.ts';

/** 2 MB of text. Longer documents are shown as plain text. */
const MAX_SOURCE = 2 * 1024 * 1024;

/** How hard the springs pull, per second: text stays about 0.15 s behind while it arrives, and catches up faster at the end. */
const FOLLOW = 13, CATCH_UP = 26, FADE = 11;

const css = `
:host { font-size: .9375em; line-height: 1.6; }
.source { white-space: pre-wrap; margin: 0; font: inherit; }
.content > :first-child { margin-block-start: 0; }
.content > :last-child { margin-block-end: 0; }
p, ul, ol, blockquote, pre, .scroll { margin-block: 0 var(--_gap, .85em); }
h1, h2, h3, h4, h5, h6 { margin-block: 1.3em .5em; line-height: 1.25; font-weight: 600; text-wrap: balance; }
h1 { font-size: 1.45em; letter-spacing: -.015em; } h2 { font-size: 1.2em; letter-spacing: -.01em; } h3 { font-size: 1.05em; } h4, h5, h6 { font-size: 1em; }
ul, ol { padding-inline-start: 1.5em; } li { margin-block: .25em; } li::marker { color: var(--_quiet); }
li:has(> .task) { list-style: none; }
.task { display: inline-block; inline-size: 1.05em; block-size: 1.05em; margin-inline: -1.45em .4em; vertical-align: -.15em; border: 1px solid var(--_quiet); border-radius: 4px; }
.task.done { border-color: var(--_accent); background: var(--_accent); } .task.done::after { content: ''; display: block; inline-size: .3em; block-size: .58em; margin: .1em auto; border: solid var(--_on-accent); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
blockquote { margin-inline: 0; padding-inline-start: 1em; border-inline-start: 2px solid color-mix(in srgb, currentColor 16%, transparent); color: var(--_quiet); }
pre { padding: calc(var(--_space) * .9) calc(var(--_space) * 1.1); overflow-x: auto; background: var(--_soft); border-radius: var(--_inner); font: .8em/1.6 var(--_mono); overflow-wrap: normal; }
code { font-family: var(--_mono); }
.inline { font-size: .85em; padding: .12em .4em; background: var(--_soft); border-radius: var(--_small); }
.scroll { overflow-x: auto; overflow-wrap: normal; inline-size: fit-content; max-inline-size: 100%; border: 1px solid var(--_line); border-radius: var(--_inner); }
table { border-collapse: collapse; font-size: .867em; } th, td { padding: .6em 1.1em; border-block-end: 1px solid var(--_line); text-align: start; vertical-align: top; }
tbody > :last-child > td { border: 0; } th { font-weight: 500; color: var(--_quiet); background: var(--_soft); } .start { text-align: left; } .end { text-align: right; } .center { text-align: center; }
hr { border: 0; border-block-start: 1px solid var(--_line); margin-block: 1.5em; }
.image img { max-inline-size: 100%; block-size: auto; border-radius: var(--_inner); }
.image.blocked { display: inline-block; padding: .1em .7em; border: 1px dashed color-mix(in srgb, currentColor 40%, transparent); border-radius: var(--_small); font-size: .9em; color: var(--_quiet); }
.cite { padding: 0 .5em; min-inline-size: 24px; font-size: .73em; line-height: 1.5; border: 0; background: var(--_soft); color: var(--_quiet); }
${linkCss}
${Fade.css}
/* Browsers disagree on what currentColor means in a highlight, so the fade needs the colours by name. */
.live a { --_base: var(--_accent); } .live :is(blockquote, th) { --_base: var(--agentry-muted, color-mix(in srgb, var(--_text) 68%, transparent)); }
/* What isn't text fades in by itself. */
.live :is(pre, .scroll, tr, hr, blockquote, li, .inline, .cite, .image) { animation: appear .35s ease-out; }
@keyframes appear { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .live * { animation: none !important; } }
`;

/** Shows Markdown from an agent, all at once or as it arrives. */
export class AgentryMarkdown extends AgentryElement {
  #content: HTMLElement;
  #notice = h('p', { class: 'notice', part: 'notice', hidden: '' });
  #plain: Text | null = null;
  #builder: Builder;
  #source = '';
  #waiting = ''; // received, not yet given to Blood
  #module: Module | null = null;
  #session = 0n;
  #bytes = 0;
  #streaming = false;
  #scheduled = false;
  #broken = 0; // failures since the last reset
  #policy: UrlPolicy = {};
  #sources: readonly Source[] = [];
  #incomplete = false;
  #reported = new Set<string>();
  #smooth = true;
  #ending = false; // finished, with some text still on its way in
  #edge = 0; // how much of the text may be shown by now
  #flow = new Spring();
  #ink = new Spring();
  #fade = new Fade();
  #time = 0;
  #shown = 0; // letters on the page
  #retry = () => this.retry();

  constructor() {
    super(css);
    this.#content = h('div', { class: 'content', part: 'content', dir: 'auto' });
    this.view.append(this.#content, this.#notice);
    this.#builder = new Builder(this.#content, { activate: (p) => this.#activate(p) });
    watchLinks(this.view, (d) => this.emit('agentry-link', d, true));
  }

  connectedCallback(): void {
    this.upgrade('smooth', 'urlPolicy', 'sources', 'value', 'incomplete');
    addEventListener('online', this.#retry);
    if (this.#waiting) this.#schedule();
  }

  disconnectedCallback(): void {
    removeEventListener('online', this.#retry);
    this.#settle();
    if (this.#session) this.#close();
  }

  /** The whole document. Setting it replaces the document and ends any stream. */
  get value(): string { return this.#source; }
  set value(text: string) {
    this.reset();
    this.#source = this.#waiting = String(text ?? '');
    this.#jump();
    this.#flush();
  }

  /** Adds text to the end. It starts to appear on the next frame. */
  override append(...chunks: string[]): void {
    const chunk = chunks.join('');
    if (!chunk) return;
    this.#ending = false;
    if (!this.#streaming) {
      this.#streaming = true;
      // Readers hear the finished text once, not every fragment.
      this.#content.ariaLive = 'polite';
      this.#content.ariaBusy = 'true';
    }
    this.#source += chunk;
    // Without a session, for example after `finish()`, Blood needs the whole text again.
    this.#waiting = this.#session ? this.#waiting + chunk : this.#source;
    this.#schedule();
  }

  /** Ends the stream: unfinished Markdown, hidden until now, shows as text, and the last block's links and citations become active. */
  finish(): void {
    if (!this.#streaming) return;
    if (this.#flowing() && this.#edge < this.#source.length) { this.#ending = true; return this.#schedule(); }
    this.#end();
  }

  #end(): void {
    this.#streaming = this.#ending = false;
    this.#jump();
    this.#flush();
    this.#content.ariaBusy = 'false';
  }

  reset(): void {
    this.#close();
    this.#builder.clear();
    this.#plain = null;
    this.#source = this.#waiting = '';
    this.#streaming = this.#ending = false;
    this.#jump();
    this.#settle();
    this.#broken = 0;
    this.#reported.clear();
    this.#content.ariaLive = this.#content.ariaBusy = null;
    this.incomplete = false;
    this.#say('');
  }

  /** Lets arriving text flow in evenly and fade in. Without it, text shows as soon as it arrives, as it also does for people who prefer less motion. */
  get smooth(): boolean { return this.#smooth; }
  set smooth(smooth: boolean) {
    this.#smooth = !!smooth;
    if (!smooth) { if (this.#ending) this.#end(); this.#settle(); if (this.#waiting) this.#schedule(); }
  }

  /** Which hosts links and images may use. Only your code can set this; content can't. */
  get urlPolicy(): UrlPolicy { return this.#policy; }
  set urlPolicy(policy: UrlPolicy) { this.#policy = structuredClone(policy ?? {}); this.#rebuild(); }

  /** Sources that markers such as `[1]` refer to. */
  get sources(): readonly Source[] { return this.#sources; }
  set sources(list: readonly Source[]) {
    this.#sources = [...(list ?? [])];
    this.#builder.options.scanText = this.#sources.length > 0;
    this.#rebuild();
  }

  /** Marks a reply that stopped before its end. */
  get incomplete(): boolean { return this.#incomplete; }
  set incomplete(on: boolean) {
    this.#incomplete = !!on;
    this.toggleAttribute('incomplete', this.#incomplete);
    this.#say(this.#incomplete ? 'This message stopped before it was finished.' : '');
  }

  /** Tries again after a failed download. Also happens when the connection returns. */
  retry(): void {
    if (this.#plain && this.#bytes <= MAX_SOURCE) { this.#broken = 0; this.#rebuild(); }
  }

  #schedule(): void {
    if (this.#scheduled) return;
    this.#scheduled = true;
    nextFrame(() => { this.#scheduled = false; this.#step(); });
  }

  #flowing(): boolean { return this.#smooth && this.isConnected && !still(); }

  /** Everything received may be shown. */
  #jump(): void { this.#edge = this.#source.length; this.#flow.rest(this.#edge); }

  /** Ends the fading. */
  #settle(): void { this.#fade.clear(); this.#ink.rest(this.#shown); this.#content.classList.remove('live'); this.#time = 0; }

  /** One frame: lets a little more text in, and darkens what is already there. */
  #step(): void {
    const all = this.#source.length;
    if (!this.#flowing()) {
      if (this.#ending) return this.#end();
      this.#jump();
      this.#settle();
      if (this.#waiting) this.#flush();
      return;
    }
    const now = performance.now(), seconds = this.#time ? Math.min((now - this.#time) / 1000, 0.1) : 1 / 60;
    this.#time = now;
    const before = this.#edge;
    const want = Math.ceil(this.#flow.move(all, this.#ending ? CATCH_UP : FOLLOW, seconds) - 0.01);
    if (want > before) this.#edge = wordEnd(this.#source, want);
    if (!this.#content.classList.contains('live')) {
      this.#content.classList.add('live');
      this.#ink.rest(this.#shown);
      for (const name of ['--_text', '--_base']) this.#content.style.setProperty(name, getComputedStyle(this.#content).color);
    }
    if (this.#edge > before || !this.#session) this.#flush();
    if (this.#ending && this.#edge === all) { this.#streaming = this.#ending = false; this.#flush(); this.#content.ariaBusy = 'false'; }
    // Blood holds back unfinished markup, so count what it let through.
    const faint = this.#shown - this.#ink.move(this.#shown, FADE, seconds);
    this.#fade.draw(this.#content, faint);
    if (this.#edge < all || faint >= 1) this.#schedule();
    else if (!this.#streaming) this.#settle();
    else this.#time = 0;
  }

  #rebuild(): void {
    if (!this.#source) return;
    this.#close();
    this.#flush();
  }

  /** Frees the module's copy. What is on the page stays. */
  #close(): void {
    if (this.#session && this.#module && !this.#module.dead) this.#module.call('wc_md_free', this.#session);
    this.#module = null;
    this.#session = 0n;
    this.#bytes = 0;
    this.#waiting = this.#source;
  }

  #flush(): void {
    // Another element's content crashed the shared module. Start over without blaming this one.
    if (this.#module?.dead) this.#close();
    if (!this.#session && !this.#waiting) return; // already shown
    const open = this.#waiting.length - (this.#source.length - this.#edge); // the part that may be shown
    const module = this.#module ?? current('md');
    if (this.#broken > 1 || (!module && this.#broken)) return this.#showSource();
    if (!module) {
      this.#showSource();
      loadModule('md').then(() => this.#flush(), () => { this.#broken = 1; this.dispatchEvent(new Event('agentry-error')); });
      return;
    }
    // An emoji can be split between two chunks; keep its first half until the rest arrives.
    const split = this.#streaming && open > 0 && /[\ud800-\udbff]/.test(this.#waiting[open - 1]!) ? open - 1 : open;
    const chunk = this.#waiting.slice(0, split);
    try {
      if (!this.#session) {
        if (chunk.length > MAX_SOURCE) return this.#tooLong();
        this.#module = module;
        this.#session = module.call('wc_md_open') as bigint;
        this.#plain = null;
        this.#builder.clear();
      }
      // At the end Blood is called even without new text, to let out what it held back.
      if (chunk || !this.#streaming) {
        const bytes = new TextEncoder().encode(chunk);
        this.#bytes += bytes.length;
        if (this.#bytes > MAX_SOURCE) return this.#tooLong();
        const cut = module.run('wc_md_append', [this.#session], [bytes], [+this.#streaming], 'wc_md_read', (out) => this.#builder.apply(out, this.#streaming));
        this.#waiting = this.#waiting.slice(split);
        if (cut) this.#say('The rest of this message is not shown because it expands into too much content.');
      } else this.#builder.settle(this.#streaming);
      this.#shown = this.#content.textContent!.length;
      // A finished document needs no session. More text would start a new one.
      if (!this.#streaming) { const left = this.#waiting; this.#close(); this.#waiting = left; }
    } catch (error) {
      // The module crashed or returned something invalid. Start again once, then fall back to text.
      console.error('agentry-markdown:', error);
      module.dead = true;
      this.#broken++;
      this.#close();
      if (this.#broken < 2) loadModule('md').then(() => this.#flush(), () => this.#showSource());
      else { this.#showSource(); this.dispatchEvent(new Event('agentry-error')); }
    }
  }

  #tooLong(): void {
    this.#close();
    this.#bytes = Infinity;
    this.#broken = 2;
    this.#showSource();
    this.#say('This message is too long to format, so it is shown as plain text.');
  }

  #showSource(): void {
    this.#jump(); // plain text doesn't flow
    if (!this.#plain) {
      this.#builder.clear();
      this.#plain = document.createTextNode('');
      this.#content.append(h('pre', { class: 'source' }, this.#plain));
    }
    const shown = this.#plain.length;
    if (shown < this.#source.length) this.#plain.appendData(this.#source.slice(shown));
    this.#shown = this.#source.length;
  }

  #say(text: string): void {
    this.#notice.textContent = text;
    this.#notice.hidden = !text;
  }

  #activate(p: Pending): void {
    if (p.kind === 'text') return this.#cite(p.node);
    if (p.kind === 'link') {
      const { ok, host } = activateLink(p.node, p.address, p.title, this.#policy);
      if (!ok) this.#blocked('link', p.address, host);
      return;
    }
    const { ok, href, host } = checkUrl('image', p.address, this.#policy);
    if (ok) {
      const img = h('img', { alt: p.description, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
      if (p.title) img.title = p.title;
      img.src = href;
      p.node.replaceChildren(img);
    } else {
      p.node.classList.add('blocked');
      p.node.textContent = `Image not loaded: ${p.description || 'no description'} (${host})`;
      this.#blocked('image', p.address, host);
    }
  }

  #blocked(kind: 'link' | 'image', address: string, host: string): void {
    const key = `${kind} ${address}`;
    if (this.#reported.has(key)) return;
    this.#reported.add(key);
    this.emit('agentry-blocked', { kind, host });
  }

  /** Swaps `[id]` for a button when the app supplied that source. */
  #cite(node: Text): void {
    const parts: (Node | string)[] = [];
    let from = 0;
    for (const m of node.data.matchAll(/\[\^?([\w-]{1,32})\]/g)) {
      const source = this.#sources.find((s) => s.id === m[1]);
      if (!source) continue;
      const button = h('button', { class: 'cite', part: 'cite', type: 'button', 'aria-label': `Source ${source.id}: ${source.title}` }, source.id);
      button.title = source.title;
      button.addEventListener('click', () => this.emit('agentry-cite', { id: source.id }));
      parts.push(node.data.slice(from, m.index), button);
      from = m.index + m[0].length;
    }
    // One node in, one node out, so the module's child positions stay right.
    if (parts.length) node.replaceWith(h('span', {}, ...parts, node.data.slice(from)));
  }
}

define('agentry-markdown', AgentryMarkdown);

declare global {
  interface HTMLElementTagNameMap { 'agentry-markdown': AgentryMarkdown }
}

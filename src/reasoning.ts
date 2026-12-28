import './markdown.ts';
import type { BloodMarkdown, UrlPolicy } from './markdown.ts';
import { BloodElement, cardCss, define, h } from './shell/element.ts';

const css = `
${cardCss}
summary { display: flex; align-items: center; gap: .6em; padding: calc(var(--_space) * .7) calc(var(--_space) * 1.1); cursor: pointer; color: var(--_quiet); font-size: .92em; font-weight: 500; border-radius: var(--_radius); list-style: none; }
summary::-webkit-details-marker { display: none; }
summary::before { content: ''; inline-size: .42em; block-size: .42em; border: solid; border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); }
:dir(rtl) > summary::before { transform: rotate(135deg); } [open] > summary::before { transform: rotate(45deg); }
summary:hover { background: var(--_soft); } summary:focus-visible { outline-offset: -2px; }
blood-markdown { padding: 0 calc(var(--_space) * 1.1) var(--_space); font-size: .95em; }
@media (prefers-reduced-motion: no-preference) {
  summary::before { transition: transform .2s cubic-bezier(.2, 0, 0, 1); }
  .thinking { color: var(--_ink); animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .8; } }
}
`;

/** Shows an agent's reasoning in a section that starts closed. */
export class BloodReasoning extends BloodElement {
  #label = h('span', { part: 'label' }, 'Reasoning');
  #details = h('details', { part: 'details' }, h('summary', { part: 'summary' }, this.#label));
  #text = '';
  #status: 'thinking' | 'done' = 'done';
  #body: BloodMarkdown | null = null;
  #policy: UrlPolicy = {};

  constructor() {
    super(css);
    this.view.append(this.#details);
    // Nothing is formatted until someone looks.
    this.#details.addEventListener('toggle', () => { if (this.#details.open && !this.#body) this.#show(); });
  }

  connectedCallback(): void { this.upgrade('value', 'status', 'urlPolicy', 'open'); }

  get value(): string { return this.#text; }
  set value(text: string) { this.#text = String(text ?? ''); this.status = 'done'; if (this.#body) this.#body.value = this.#text; }

  override append(...chunks: string[]): void {
    const chunk = chunks.join('');
    if (!chunk) return;
    this.#text += chunk;
    this.status = 'thinking';
    this.#body?.append(chunk);
  }

  finish(): void { this.status = 'done'; this.#body?.finish(); }

  get status(): 'thinking' | 'done' { return this.#status; }
  set status(status: 'thinking' | 'done') {
    this.#status = status === 'thinking' ? 'thinking' : 'done';
    this.#label.textContent = this.#status === 'thinking' ? 'Thinking…' : 'Reasoning';
    this.#label.className = this.#status;
  }

  get open(): boolean { return this.#details.open; }
  set open(open: boolean) { this.#details.open = !!open; }

  /** Passed to the `<blood-markdown>` inside. */
  get urlPolicy(): UrlPolicy { return this.#policy; }
  set urlPolicy(policy: UrlPolicy) { this.#policy = policy; if (this.#body) this.#body.urlPolicy = policy; }

  #show(): void {
    this.#body = h('blood-markdown', { part: 'content' });
    this.#body.urlPolicy = this.#policy;
    this.#details.append(this.#body);
    if (this.#status === 'thinking') this.#body.append(this.#text);
    else this.#body.value = this.#text;
  }
}

define('blood-reasoning', BloodReasoning);

declare global {
  interface HTMLElementTagNameMap { 'blood-reasoning': BloodReasoning }
}

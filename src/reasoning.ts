import './markdown.ts';
import type { BloodMarkdown, UrlPolicy } from './markdown.ts';
import { BloodElement, define, h } from './shell/element.ts';

const css = `
details { border: 1px solid var(--_line); border-radius: var(--_radius); }
summary { padding: .5em .8em; cursor: pointer; color: var(--_quiet); border-radius: inherit; }
blood-markdown { padding: .2em .8em .8em; }
@media (prefers-reduced-motion: no-preference) {
  .thinking { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .55; } }
}`;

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

import './markdown.ts';
import type { AgentryMarkdown, UrlPolicy } from './markdown.ts';
import { AgentryElement, define, h } from './shell/element.ts';
import { CHEVRON, icon, iconCss } from './shell/icon.ts';

const css = `
${iconCss}:host { font-size: .8125em; line-height: 1.45; }
summary { display: inline-flex; align-items: center; gap: .45em; min-block-size: 24px; padding-inline-end: .3em; cursor: pointer; list-style: none; font-weight: 500; color: var(--_quiet); }
summary::-webkit-details-marker { display: none; }
summary:hover { color: inherit; } [open] .chevron { transform: rotate(180deg); }
agentry-markdown { margin-block-start: .35em; padding-inline-start: 1.1em; border-inline-start: 2px solid color-mix(in srgb, currentColor 16%, transparent); font-size: 1em; line-height: 1.5; color: var(--_quiet); --_gap: .4em; }
@media (prefers-reduced-motion: no-preference) {
  .chevron { transition: transform .2s cubic-bezier(.2, 0, 0, 1); }
  /* Full-strength text, so it stays readable at the faintest point. */
  summary:has(.thinking) { color: inherit; }
  .thinking { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .75; } }
}
`;

/** Shows an agent's reasoning in a section that starts closed. */
export class AgentryReasoning extends AgentryElement {
  #chevron = icon(CHEVRON);
  #label = h('span', { part: 'label' }, 'Reasoning');
  #details = h('details', { part: 'details' }, h('summary', { part: 'summary' }, icon('M12 3.5 14 10l6.5 2L14 14l-2 6.5L10 14l-6.5-2L10 10Z'), this.#label, this.#chevron));
  #text = '';
  #started = 0;
  #duration: number | null = null;
  #status: 'thinking' | 'done' = 'done';
  #body: AgentryMarkdown | null = null;
  #policy: UrlPolicy = {};
  #smooth = true;

  constructor() {
    super(css);
    this.#chevron.classList.add('chevron');
    this.view.append(this.#details);
    // Nothing is formatted until someone looks.
    this.#details.addEventListener('toggle', () => { if (this.#details.open && !this.#body) this.#show(); });
  }

  connectedCallback(): void { this.upgrade('smooth', 'value', 'status', 'duration', 'urlPolicy', 'open'); }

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
    const next = status === 'thinking' ? 'thinking' : 'done';
    if (next !== this.#status) {
      if (next === 'thinking') { this.#started = performance.now(); this.#duration = null; }
      else this.#duration = (performance.now() - this.#started) / 1000;
    }
    this.#status = next;
    this.#title();
  }

  /** How long the agent thought, in seconds. Timed while it streams; set it for a saved conversation. */
  get duration(): number | null { return this.#duration; }
  set duration(seconds: number | null) { this.#duration = typeof seconds === 'number' && seconds >= 0 && seconds < Infinity ? seconds : null; this.#title(); }

  #title(): void {
    const s = this.#duration === null ? 0 : Math.max(1, Math.round(this.#duration));
    const time = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
    this.#label.textContent = this.#status === 'thinking' ? 'Thinking…' : s ? `Thought for ${time}` : 'Reasoning';
    this.#label.className = this.#status;
  }

  get open(): boolean { return this.#details.open; }
  set open(open: boolean) { this.#details.open = !!open; }

  /** Passed to the `<agentry-markdown>` inside. */
  get urlPolicy(): UrlPolicy { return this.#policy; }
  set urlPolicy(policy: UrlPolicy) { this.#policy = policy; if (this.#body) this.#body.urlPolicy = policy; }

  /** Lets arriving text flow in evenly and fade in. */
  get smooth(): boolean { return this.#smooth; }
  set smooth(smooth: boolean) { this.#smooth = !!smooth; if (this.#body) this.#body.smooth = this.#smooth; }

  #show(): void {
    this.#body = h('agentry-markdown', { part: 'content' });
    this.#body.smooth = this.#smooth;
    this.#body.urlPolicy = this.#policy;
    this.#details.append(this.#body);
    if (this.#status === 'thinking') this.#body.append(this.#text);
    else this.#body.value = this.#text;
  }
}

define('agentry-reasoning', AgentryReasoning);

declare global {
  interface HTMLElementTagNameMap { 'agentry-reasoning': AgentryReasoning }
}

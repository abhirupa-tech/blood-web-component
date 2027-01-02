import { AgentryElement, define, h } from './shell/element.ts';

const css = `
/* Not clipped, so focus rings of the content stay whole. */
:host { contain: layout style; --_tint: var(--agentry-accent, #4a7fd0); --_pad: calc(var(--_space) * .6) var(--_space); }
.body { line-height: 1.5; border-radius: var(--_radius); }
/* See-through, so it suits any page. It keeps the full width: tables need the room, and the edge stays still while text streams in. */
.agent { padding: var(--agentry-agent-padding, var(--_pad)); color: var(--agentry-agent-text, inherit); background: var(--agentry-agent-background, light-dark(color-mix(in srgb, oklch(from var(--_tint) min(l, .6) c h) 7%, transparent), color-mix(in srgb, oklch(from var(--_tint) max(l, .75) c h) 11%, transparent))); }
.user { inline-size: fit-content; max-inline-size: min(85%, 36em); padding: var(--_pad); font-size: .9375em; color: var(--agentry-user-text, var(--_ink)); background: var(--agentry-user-background, var(--agentry-surface, light-dark(#ebebee, #29292d))); white-space: pre-wrap; }
.end { inline-size: fit-content; margin-inline-start: auto; }
::slotted(*) { white-space: normal; }
::slotted(:not(:first-child)) { margin-block-start: .75em; }
.user ::slotted(agentry-markdown) { font-size: 1em; }
.who { user-select: none; }
.dots { display: flex; gap: .3em; padding-block: .6em; color: var(--_quiet); }
.dots i { inline-size: .4em; block-size: .4em; border-radius: 50%; background: currentColor; }
@media (prefers-reduced-motion: no-preference) {
  .dots i { animation: wait 1.2s ease-in-out infinite; }
  .dots :nth-child(2) { animation-delay: .15s; } .dots :nth-child(3) { animation-delay: .3s; }
  @keyframes wait { 0%, 60%, 100% { opacity: .35; } 30% { opacity: 1; } }
}
@media (forced-colors: active) { .body { border: 1px solid; } .dots i { background: CanvasText; } }
`;

/** One message in a conversation. Put text or any elements inside it. */
export class AgentryMessage extends AgentryElement {
  #who = h('span', { class: 'sr who' });
  #dots = h('div', { class: 'dots', part: 'working', 'aria-hidden': 'true', hidden: '' }, h('i'), h('i'), h('i'));
  #status = h('span', { class: 'sr', role: 'status' });
  #body = h('div', { part: 'body' }, h('slot'), this.#dots);
  #from: 'agent' | 'user' = 'agent';
  #side: 'auto' | 'start' | 'end' = 'auto';
  #label = '';

  constructor() {
    super(css);
    this.view.append(this.#who, this.#body, this.#status);
    this.#draw();
  }

  connectedCallback(): void { this.upgrade('from', 'side', 'label', 'working'); }

  /** Who wrote it. */
  get from(): 'agent' | 'user' { return this.#from; }
  set from(from: 'agent' | 'user') { this.#from = from === 'user' ? 'user' : 'agent'; this.#draw(); }

  /** Where it sits. `auto` puts the person at the end and the agent at the start. */
  get side(): 'auto' | 'start' | 'end' { return this.#side; }
  set side(side: 'auto' | 'start' | 'end') { this.#side = side === 'start' || side === 'end' ? side : 'auto'; this.#draw(); }

  /** The writer's name for screen readers. */
  get label(): string { return this.#label || (this.#from === 'user' ? 'You' : 'Agent'); }
  set label(label: string) { this.#label = String(label ?? ''); this.#draw(); }

  /** Shows that more is coming. */
  get working(): boolean { return !this.#dots.hidden; }
  set working(working: boolean) {
    if (!!working === this.working) return;
    this.#dots.hidden = !working;
    this.#status.textContent = working ? 'Working…' : 'Reply ready';
  }

  #draw(): void {
    const end = this.#side === 'auto' ? this.#from === 'user' : this.#side === 'end';
    this.#body.className = `body ${this.#from}${end ? ' end' : ''}`;
    this.#who.textContent = `${this.label}: `;
  }
}

define('agentry-message', AgentryMessage);

declare global {
  interface HTMLElementTagNameMap { 'agentry-message': AgentryMessage }
}

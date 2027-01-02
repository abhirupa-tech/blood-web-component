import { AgentryElement, define, h } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';
import { icon, iconCss } from './shell/icon.ts';

export type StepStatus = 'waiting' | 'running' | 'done' | 'failed';
export interface PlanStep {
  label: string;
  /** `waiting` unless you set it. */
  status?: StepStatus;
  /** A short remark below the label. */
  note?: string;
}

const LABELS: Record<StepStatus, string> = { waiting: 'Waiting', running: 'In progress', done: 'Done', failed: 'Failed' };
const ICONS: Record<StepStatus, string> = { waiting: '', running: 'M12 12h.01', done: 'm6.5 12.5 3.5 3.5 7.5-8', failed: 'm8 8 8 8M16 8l-8 8' };

const css = `
${iconCss}:host { font-size: .875em; line-height: 1.45; }
ol { margin: 0; padding: 0; list-style: none; }
li { position: relative; display: flex; gap: calc(var(--_space) * .8); padding-block-end: calc(var(--_space) * 1.2); } li:last-child { padding-block-end: 0; }
/* The line between two steps. */
li:not(:last-child)::before { content: ''; position: absolute; inset-block: 1.9em .2em; inset-inline-start: calc(.8em - .5px); inline-size: 1px; background: var(--_line); }
.mark { flex: none; display: grid; place-items: center; inline-size: 1.6em; block-size: 1.6em; border: 1.5px solid color-mix(in srgb, currentColor 32%, transparent); border-radius: 50%; }
.mark .icon { inline-size: 1.1em; block-size: 1.1em; stroke-width: 2.25; }
.done .mark { color: var(--_on-accent); background: var(--_accent); border-color: transparent; }
.running .mark { color: var(--_accent); border-color: currentColor; } .running .icon { stroke-width: 9; }
.failed .mark { color: var(--_danger); border-color: currentColor; }
.text { min-inline-size: 0; padding-block-start: .08em; } .running .label { font-weight: 500; } .waiting .label { color: var(--_quiet); }
.note { display: block; font-size: .929em; color: var(--_quiet); }
@media (prefers-reduced-motion: no-preference) { .running .icon { animation: pulse 1.6s ease-in-out infinite; } @keyframes pulse { 50% { opacity: .4; } } }
@media (forced-colors: active) { .mark { border-color: CanvasText; } li::before { background: CanvasText; } }
${hiddenCss}
`;

/** Shows the agent's steps, ticked off as it works. Your app supplies the steps and updates them. */
export class AgentryPlan extends AgentryElement {
  #list = h('ol', { part: 'list', 'aria-label': 'Plan' });
  #status = h('span', { class: 'sr', role: 'status' });
  #steps: readonly PlanStep[] = [];

  constructor() {
    super(css);
    this.view.append(this.#list, this.#status);
  }

  connectedCallback(): void { this.upgrade('label', 'steps'); if (!this.#steps.length) this.hidden = true; }

  /** The steps in order. Set the whole list again when something changes. */
  get steps(): readonly PlanStep[] { return this.#steps; }
  set steps(steps: readonly PlanStep[]) {
    const before = this.#steps;
    this.#steps = structuredClone(steps ?? []) as PlanStep[];
    this.hidden = !this.#steps.length;
    const news = this.#steps.filter((s, i) => before[i]?.label === s.label && state(before[i]!) !== state(s) && /^(done|failed)$/.test(state(s)));
    if (news.length) this.#status.textContent = news.map((s) => `${s.label}: ${LABELS[state(s)]}`).join('. ');
    this.#list.replaceChildren(...this.#steps.map((step) => {
      const status = state(step), label = h('span', { class: 'label', part: 'label' }), text = h('span', { class: 'text' }, label, h('span', { class: 'sr' }, `, ${LABELS[status]}. `));
      addVisible(label, String(step.label ?? ''));
      if (step.note) { const note = h('span', { class: 'note', part: 'note' }); addVisible(note, String(step.note)); text.append(note); }
      return h('li', { class: status, part: 'step', ...(status === 'running' ? { 'aria-current': 'step' } : {}) }, h('span', { class: 'mark' }, icon(ICONS[status])), text);
    }));
  }

  /** The list's name for screen readers. */
  get label(): string { return this.#list.ariaLabel!; }
  set label(label: string) { this.#list.ariaLabel = String(label || 'Plan'); }
}

const state = (step: PlanStep): StepStatus => (Object.hasOwn(LABELS, step.status ?? '') ? step.status! : 'waiting');

define('agentry-plan', AgentryPlan);

declare global {
  interface HTMLElementTagNameMap { 'agentry-plan': AgentryPlan }
}

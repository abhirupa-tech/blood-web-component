import { AgentryElement, cardCss, define, h, nextFrame, pillCss } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';
import { CHEVRON, icon, iconCss } from './shell/icon.ts';
import type { UrlPolicy } from './shell/policy.ts';

export type ToolStatus = 'running' | 'waiting' | 'done' | 'failed';
/** Plain text, or the way the app wants it shown. */
export type ToolResult = string | { markdown: string } | { json: unknown } | { oldText: string; newText: string };

const LABELS: Record<ToolStatus, string> = { running: 'Running', waiting: 'Waiting for you', done: 'Done', failed: 'Failed' };
const RING = 'M21 12A9 9 0 1 1 3 12a9 9 0 0 1 18 0Z';
const ICONS: Record<ToolStatus, string> = { running: `${RING}M12 7.5V12l3 2`, waiting: `${RING}M12 7.5V12l3 2`, done: `${RING}M8.5 12.3l2.4 2.4 4.6-5`, failed: `${RING}M9 9l6 6M15 9l-6 6` };
/** Longer plain text is cut, with a notice. */
const MAX_TEXT = 100_000;

const css = `
${cardCss}${pillCss}${iconCss}
:host { padding: calc(var(--_space) * .92) calc(var(--_space) * 1.08); }
.top { display: flex; gap: .6em; align-items: center; }
.running, .waiting, .done, .failed { --_tone: var(--_accent); } .waiting { --_tone: var(--_warn); } .done { --_tone: var(--_ok); } .failed { --_tone: var(--_danger); }
.top > .icon { color: var(--_tone); }
.name { flex: 1; min-inline-size: 0; font: .923em/1.5 var(--_mono); }
.toggle { display: grid; place-items: center; inline-size: 24px; block-size: 24px; padding: 0; margin-inline: -.2em; border: 0; color: var(--_quiet); } [aria-expanded=true] > .icon { transform: rotate(180deg); }
.body { display: grid; gap: .3em; margin-block-start: calc(var(--_space) * .77); padding: calc(var(--_space) * .77) calc(var(--_space) * .92); background: var(--_soft); border-radius: var(--_inner); }
section { min-inline-size: 0; }
pre { margin: 0; white-space: pre-wrap; font: .923em/1.5 var(--_mono); color: var(--_quiet); }
.result pre { color: var(--_tone); } .result:has(pre) { display: flex; gap: .6em; font-family: var(--_mono); } .result:has(pre)::before { content: '→'; content: '→' / ''; font-size: .923em; line-height: 1.5; color: var(--_tone); }
.result > :last-child { font-size: 1em; } .result > pre:last-child, .result > agentry-json:last-child, .inputs > agentry-json { font-size: .923em; }
.result > agentry-diff { margin-block: .3em; }
agentry-json::part(root) { display: none; } agentry-json::part(entries) { margin: 0; padding: 0; border: 0; }
@media (prefers-reduced-motion: no-preference) { .toggle > .icon { transition: transform .2s cubic-bezier(.2, 0, 0, 1); } .running .pill::before { animation: pulse 1.4s ease-in-out infinite; } @keyframes pulse { 50% { opacity: .35; } } }
${hiddenCss}
`;

/** Shows one tool call: its name, inputs, status and result. It never runs the tool. */
export class AgentryToolCall extends AgentryElement {
  #name = h('span', { class: 'name', part: 'name' });
  #state = h('span', { class: 'pill', part: 'status', role: 'status' }, LABELS.running);
  #inputs = h('section', { class: 'inputs', part: 'inputs', hidden: '' }, h('h3', { class: 'sr' }, 'Inputs'));
  #output = h('section', { class: 'result', part: 'result', hidden: '' }, h('h3', { class: 'sr' }, 'Result'));
  #body = h('div', { class: 'body', part: 'body', hidden: '' }, this.#inputs, this.#output);
  #toggle = h('button', { type: 'button', class: 'toggle', part: 'toggle', 'aria-label': 'Details', 'aria-expanded': 'true', hidden: '' }, icon(CHEVRON));
  #card = h('div', { class: 'running' }, h('div', { class: 'top' }, icon(ICONS.running), this.#name, this.#state, this.#toggle), this.#body);
  #title = '';
  #status: ToolStatus = 'running';
  #args = '';
  #result: ToolResult | null = null;
  #queued = false;

  constructor() {
    super(css);
    this.view.append(this.#card);
    this.#toggle.addEventListener('click', () => { this.open = !this.open; });
  }

  connectedCallback(): void { this.upgrade('name', 'status', 'args', 'result', 'urlPolicy', 'open'); }

  urlPolicy: UrlPolicy | null = null;

  get name(): string { return this.#title; }
  set name(name: string) { this.#title = String(name ?? ''); this.#name.replaceChildren(); addVisible(this.#name, this.#title); }

  get status(): ToolStatus { return this.#status; }
  set status(status: ToolStatus) {
    this.#status = status in LABELS ? status : 'running';
    this.#card.className = this.#status;
    this.#card.querySelector('path')!.setAttribute('d', ICONS[this.#status]);
    this.#state.textContent = LABELS[this.#status];
  }

  /** Whether the inputs and result are shown. They are, until someone closes them. */
  get open(): boolean { return this.#toggle.ariaExpanded === 'true'; }
  set open(open: boolean) { this.#toggle.ariaExpanded = String(!!open); this.#fold(); }

  #fold(): void {
    this.#toggle.hidden = this.#inputs.hidden && this.#output.hidden;
    this.#body.hidden = this.#toggle.hidden || !this.open;
  }

  /** The complete inputs, as JSON text or an object. */
  get args(): string { return this.#args; }
  set args(args: string | object) {
    this.#args = typeof args === 'string' ? args : JSON.stringify(args) ?? '';
    this.#showArgs(true);
  }

  /** Adds streamed inputs. They stay plain text until `args` is set or they form valid JSON. */
  appendArgs(chunk: string): void {
    this.#args += chunk;
    if (this.#queued) return;
    this.#queued = true;
    nextFrame(() => { this.#queued = false; this.#showArgs(false); });
  }

  get result(): ToolResult | null { return this.#result; }
  set result(result: ToolResult | null) { this.#result = result; void this.#showResult(); }

  #showArgs(complete: boolean): void {
    const text = this.#args.trim();
    this.#inputs.hidden = !text;
    this.#fold();
    // Checking every fragment of a long input would be slow, so only plausible ends are tried.
    const try_ = complete || (text.length < 100_000 && /[}\]]$/.test(text));
    if (try_ && isJson(text)) {
      void import('./json.ts').then(() => {
        if (this.#args.trim() !== text) return;
        const view = h('agentry-json');
        view.value = text;
        fill(this.#inputs, view);
      });
    }
    // Shown at once; the tree replaces it when ready.
    fill(this.#inputs, plain(text));
  }

  async #showResult(): Promise<void> {
    const r = this.#result;
    this.#output.hidden = r === null || r === undefined;
    this.#fold();
    if (r === null || r === undefined) return;
    if (typeof r === 'string') return fill(this.#output, plain(r));
    let view: HTMLElement;
    if ('markdown' in r) {
      await import('./markdown.ts');
      const m = h('agentry-markdown');
      if (this.urlPolicy) m.urlPolicy = this.urlPolicy;
      m.value = r.markdown;
      view = m;
    } else if ('json' in r) {
      await import('./json.ts');
      const j = h('agentry-json');
      j.value = r.json;
      view = j;
    } else {
      await import('./diff.ts');
      view = Object.assign(h('agentry-diff'), { oldText: r.oldText, newText: r.newText });
    }
    if (this.#result === r) fill(this.#output, view);
  }
}

function plain(text: string): HTMLElement {
  const pre = h('pre');
  addVisible(pre, text.slice(0, MAX_TEXT));
  return text.length > MAX_TEXT ? h('div', {}, pre, h('p', { class: 'notice' }, `${(text.length - MAX_TEXT).toLocaleString()} more characters are not shown.`)) : pre;
}

const fill = (section: HTMLElement, view: HTMLElement): void => section.replaceChildren(section.firstElementChild!, view);
const isJson = (text: string): boolean => { try { JSON.parse(text); return true; } catch { return false; } };

define('agentry-tool-call', AgentryToolCall);

declare global {
  interface HTMLElementTagNameMap { 'agentry-tool-call': AgentryToolCall }
}

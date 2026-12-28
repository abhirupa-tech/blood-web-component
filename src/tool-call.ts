import { BloodElement, cardCss, define, h, nextFrame } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';
import type { UrlPolicy } from './shell/policy.ts';

export type ToolStatus = 'running' | 'waiting' | 'done' | 'failed';
/** Plain text, or the way the app wants it shown. */
export type ToolResult = string | { markdown: string } | { json: unknown } | { oldText: string; newText: string };

const LABELS: Record<ToolStatus, string> = { running: 'Running', waiting: 'Waiting for you', done: 'Done', failed: 'Failed' };
/** Longer plain text is cut, with a notice. */
const MAX_TEXT = 100_000;

const css = `
${cardCss}
.top { display: flex; flex-wrap: wrap; gap: .3em .8em; align-items: center; padding: calc(var(--_space) * .8) calc(var(--_space) * 1.1); }
.name { font: 600 .92em/1.5 var(--_mono); }
.status { margin-inline-start: auto; padding: .15em .8em; font-size: .82em; font-weight: 500; border-radius: var(--_pill); background: var(--_soft); }
.status::before { content: '●'; content: '●' / ''; margin-inline-end: .4em; }
.done::before { content: '✓'; content: '✓' / ''; } .failed::before { content: '✕'; content: '✕' / ''; }
.failed { color: var(--_danger); }
section { padding: 0 calc(var(--_space) * 1.1) var(--_space); }
h3 { margin: 0 0 .4em; font-size: .8em; font-weight: 500; color: var(--_quiet); }
pre { margin: 0; white-space: pre-wrap; font: .875em/1.6 var(--_mono); }
@media (prefers-reduced-motion: no-preference) { .running::before { animation: pulse 1.4s ease-in-out infinite; } @keyframes pulse { 50% { opacity: .35; } } }
${hiddenCss}
`;

/** Shows one tool call: its name, inputs, status and result. It never runs the tool. */
export class BloodToolCall extends BloodElement {
  #name = h('span', { class: 'name', part: 'name' });
  #state = h('span', { class: 'status running', part: 'status', role: 'status' }, LABELS.running);
  #inputs = h('section', { part: 'inputs', hidden: '' }, h('h3', {}, 'Inputs'));
  #output = h('section', { part: 'result', hidden: '' }, h('h3', {}, 'Result'));
  #title = '';
  #status: ToolStatus = 'running';
  #args = '';
  #result: ToolResult | null = null;
  #queued = false;

  constructor() {
    super(css);
    this.view.append(h('div', { class: 'top' }, this.#name, this.#state), this.#inputs, this.#output);
  }

  connectedCallback(): void { this.upgrade('name', 'status', 'args', 'result', 'urlPolicy'); }

  urlPolicy: UrlPolicy | null = null;

  get name(): string { return this.#title; }
  set name(name: string) { this.#title = String(name ?? ''); this.#name.replaceChildren(); addVisible(this.#name, this.#title); }

  get status(): ToolStatus { return this.#status; }
  set status(status: ToolStatus) {
    this.#status = status in LABELS ? status : 'running';
    this.#state.className = `status ${this.#status}`;
    this.#state.textContent = LABELS[this.#status];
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
    // Checking every fragment of a long input would be slow, so only plausible ends are tried.
    const try_ = complete || (text.length < 100_000 && /[}\]]$/.test(text));
    if (try_ && isJson(text)) {
      void import('./json.ts').then(() => {
        if (this.#args.trim() !== text) return;
        const view = h('blood-json');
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
    if (r === null || r === undefined) return;
    if (typeof r === 'string') return fill(this.#output, plain(r));
    let view: HTMLElement;
    if ('markdown' in r) {
      await import('./markdown.ts');
      const m = h('blood-markdown');
      if (this.urlPolicy) m.urlPolicy = this.urlPolicy;
      m.value = r.markdown;
      view = m;
    } else if ('json' in r) {
      await import('./json.ts');
      const j = h('blood-json');
      j.value = r.json;
      view = j;
    } else {
      await import('./diff.ts');
      view = Object.assign(h('blood-diff'), { oldText: r.oldText, newText: r.newText });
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

define('blood-tool-call', BloodToolCall);

declare global {
  interface HTMLElementTagNameMap { 'blood-tool-call': BloodToolCall }
}

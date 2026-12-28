import { BloodElement, cardCss, define, h } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';
import { inexact, pretty } from './shell/scan.ts';

/** An AG-UI interrupt: something the agent needs from a person before it can go on. */
export interface Interrupt {
  id: string;
  reason: string;
  message?: string;
  toolCallId?: string;
  responseSchema?: Record<string, any>;
  expiresAt?: string;
}
export interface RequestToolCall {
  id: string;
  name: string;
  /** The inputs as sent: JSON text, or an object. */
  args: string | object;
  /** Set by your app when the call changes a text, to show the change as well. */
  diff?: { oldText: string; newText: string };
}
/** One entry of AG-UI's `resume` array. */
export interface ResumeEntry { interruptId: string; status: 'resolved' | 'cancelled'; payload?: unknown }

type Schema = Record<string, any>;
interface Field { name: string | null; schema: Schema; required: boolean; choices: { value: unknown; label: string }[] | null }
type Plan =
  | { kind: 'decision'; bare: boolean; fields: Field[]; edits: boolean }
  | { kind: 'question'; fields: Field[] }
  | { kind: 'custom' };

/** Buttons ignore clicks this soon after appearing, so a click meant for something else can't approve. */
const GUARD_MS = 500;
const MAX_FIELDS = 20;
const MAX_CHOICES = 100;

const css = `
${cardCss}
:host { --_warn: var(--blood-warning, light-dark(#9a6700, #f0c04a)); padding: calc(var(--_space) * 1.2); background: color-mix(in oklab, var(--blood-warning, light-dark(#ffb300, #f0c04a)) 9%, var(--_card)); }
section + section { margin-block-start: 1.2em; padding-block-start: 1.2em; border-block-start: 1px solid var(--_line); }
h2 { margin: 0 0 .6em; font-size: 1.08em; font-weight: 600; } h3 { margin: 1em 0 .4em; font-size: .82em; font-weight: 500; color: var(--_quiet); }
h2::before { content: ''; display: inline-block; inline-size: .55em; block-size: .55em; margin-inline-end: .55em; vertical-align: .08em; border-radius: 50%; background: var(--_warn); }
.tool { font-family: var(--_mono); font-size: .95em; }
blockquote { margin: .3em 0; padding-inline-start: .9em; border-inline-start: 2px solid color-mix(in srgb, currentColor 30%, transparent); white-space: pre-wrap; }
pre { margin: 0; padding: calc(var(--_space) * .8) var(--_space); background: var(--_soft); border-radius: var(--_inner); white-space: pre-wrap; font: .875em/1.6 var(--_mono); }
fieldset { border: 0; padding: 0; margin: .9em 0 0; min-inline-size: 0; }
label, legend { display: block; padding: 0; font-weight: 500; } .choice { display: flex; gap: .6em; align-items: center; font-weight: 400; min-block-size: 32px; }
.hint { margin: .1em 0 .3em; font-size: .875em; color: var(--_quiet); }
textarea, select, input[type=number] { display: block; inline-size: 100%; margin-block-start: .4em; }
textarea.edit { font: .875em/1.6 var(--_mono); } textarea { resize: vertical; }
.actions { display: flex; flex-wrap: wrap; gap: .6em; margin-block-start: 1.1em; }
.actions button { min-block-size: 40px; padding-inline: 1.5em; background: color-mix(in srgb, currentColor 10%, transparent); }
.actions button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 17%, transparent); }
.actions button[aria-pressed=true], .actions button[aria-pressed=true]:hover { background: var(--_accent); color: var(--_on-accent); }
.state { margin: 1em 0 0; } .state:empty { margin: 0; }
button:disabled { opacity: .55; cursor: not-allowed; }
.error { margin: .3em 0 0; color: var(--_danger); }
blood-diff { margin-block-start: .5em; }
@media (forced-colors: active) { button[aria-pressed=true] { border: 3px solid Highlight; } }
${hiddenCss}
`;

/**
 * Asks a person to answer an agent's open requests. It fires `blood-response` once, with every answer
 * in AG-UI's `resume` format. It never runs anything: your app sends the answer, and your server
 * must still check it.
 */
export class BloodRequest extends BloodElement {
  #requests: readonly Interrupt[] = [];
  #calls: readonly RequestToolCall[] = [];
  #answers = new Map<string, ResumeEntry>();
  #answered = new Set<string>();
  #readyAt = 0;
  #timer = 0;

  constructor() { super(css); }

  connectedCallback(): void { this.upgrade('toolCalls', 'requests'); this.#render(); }
  disconnectedCallback(): void { clearTimeout(this.#timer); }

  /** Every open interrupt of the run. AG-UI needs all of them answered together. */
  get requests(): readonly Interrupt[] { return this.#requests; }
  set requests(list: readonly Interrupt[]) {
    const next = structuredClone(list ?? []) as Interrupt[];
    // Setting the same requests again must not clear what someone typed, or reopen an answered set.
    if (same(next, this.#requests)) return;
    this.#requests = next;
    this.#render();
  }

  /** The tool calls the requests refer to, so the reader sees the real inputs. */
  get toolCalls(): readonly RequestToolCall[] { return this.#calls; }
  set toolCalls(list: readonly RequestToolCall[]) {
    const next = structuredClone(list ?? []) as RequestToolCall[];
    if (same(next, this.#calls)) return;
    this.#calls = next;
    this.#render();
  }

  /** Answers a request that your app shows its own form for. Leave out `payload` to cancel it. */
  respond(id: string, ...payload: [payload?: unknown]): void {
    if (!this.#requests.some((r) => r.id === id) || this.#locked()) return;
    this.#answer(id, payload.length ? { interruptId: id, status: 'resolved', payload: payload[0] } : { interruptId: id, status: 'cancelled' });
  }

  get #key(): string { return JSON.stringify(this.#requests.map((r) => r.id)); }

  /** Why nothing can be answered now, or null. */
  #locked(): string | null {
    if (this.#answered.has(this.#key)) return 'Answer sent.';
    // An unreadable expiry counts as expired: a late answer would be refused anyway.
    if (this.#requests.some((r) => r.expiresAt !== undefined && !(Date.parse(r.expiresAt) > Date.now()))) return 'This request has expired and can no longer be answered.';
    return null;
  }

  #render(): void {
    clearTimeout(this.#timer);
    this.#answers.clear();
    this.hidden = !this.#requests.length;
    this.view.replaceChildren();
    if (!this.#requests.length || !this.isConnected) return;
    this.setAttribute('role', 'group');
    this.ariaLabel ??= 'Request from the agent';
    this.#readyAt = performance.now() + GUARD_MS;
    const several = this.#requests.length > 1;
    this.view.append(...this.#requests.map((r, i) => this.#section(r, several ? `Request ${i + 1} of ${this.#requests.length}: ` : '', several)));
    if (several) {
      const send = this.#button('Send all answers', () => this.#send());
      send.classList.add('send');
      send.disabled = true;
      this.view.append(h('div', { class: 'actions' }, send));
    }
    this.view.append(h('p', { class: 'state', role: 'status', part: 'state' }));
    const locked = this.#locked();
    if (locked) return this.#lock(locked);
    const ends = Math.min(...this.#requests.map((r) => (r.expiresAt ? Date.parse(r.expiresAt) : Infinity)));
    const wait = () => {
      const left = ends - Date.now();
      if (left <= 0) this.#lock(this.#locked() ?? '');
      else if (left < Infinity) this.#timer = setTimeout(wait, Math.min(left + 10, 2 ** 31 - 1)) as unknown as number;
    };
    wait();
  }

  #lock(why: string): void {
    for (const el of this.view.querySelectorAll<HTMLButtonElement>('button, textarea, select, input')) el.disabled = true;
    this.view.querySelector('.state')!.textContent = why;
  }

  #section(r: Interrupt, prefix: string, several: boolean): HTMLElement {
    const plan = planFor(r);
    const call = r.toolCallId === undefined ? undefined : this.#calls.find((c) => c.id === r.toolCallId);
    const missing = r.toolCallId !== undefined && !call;
    const title = h('h2', {}, prefix);
    if (call || missing) {
      title.append('The agent wants to run ');
      const name = h('span', { class: 'tool' });
      if (call) addVisible(name, call.name); else name.textContent = 'an unnamed tool';
      title.append(name);
    } else title.append(plan.kind === 'decision' ? 'The agent asks for your decision' : 'The agent has a question');
    const section = h('section', { part: 'request' }, title);

    let args = '';
    if (call) {
      const raw = typeof call.args === 'string' ? call.args : JSON.stringify(call.args) ?? '';
      let valid = true;
      try { JSON.parse(raw); args = pretty(raw); } catch { args = raw; valid = false; }
      const pre = h('pre', { part: 'inputs' });
      addVisible(pre, args);
      section.append(h('h3', {}, valid ? 'Exact inputs' : 'Exact inputs (not valid JSON)'), args ? pre : h('p', { class: 'hint' }, 'None'));
      if (call.diff) section.append(h('h3', {}, 'What would change'), diff(call.diff.oldText, call.diff.newText));
      if (!valid && plan.kind === 'decision') plan.edits = false;
    }
    if (missing) section.append(h('p', { class: 'error' }, 'The inputs of this tool call were not provided, so it can’t be approved here.'));
    if (r.message) {
      const claim = h('blockquote', { part: 'claim' });
      addVisible(claim, r.message);
      section.append(h('h3', {}, call || missing ? 'What the agent says about it (not verified)' : 'The agent says'), claim);
    }

    const actions = h('div', { class: 'actions' });
    const problem = h('p', { class: 'error', role: 'alert' });
    const choose = (button: HTMLButtonElement | null, entry: ResumeEntry) => {
      for (const b of actions.children) b.setAttribute('aria-pressed', String(b === button));
      this.#answer(r.id, entry);
    };
    // Changing an input after choosing withdraws the answer, so nothing unseen is sent.
    section.addEventListener('input', () => {
      problem.textContent = '';
      if (!this.#answers.delete(r.id)) return;
      for (const b of actions.children) b.setAttribute('aria-pressed', 'false');
      this.#update();
    });
    const button = (label: string, entry: () => ResumeEntry | null) => {
      const b = this.#button(label, () => { const e = entry(); if (e) choose(several ? b : null, e); });
      if (several) b.setAttribute('aria-pressed', 'false');
      actions.append(b);
      return b;
    };
    const fail = (text: string): null => { problem.textContent = text; return null; };

    if (plan.kind === 'custom') {
      section.append(h('slot', { name: r.id }, h('p', { class: 'hint' }, 'This question needs a form that this app has not provided.')));
      button('Cancel', () => ({ interruptId: r.id, status: 'cancelled' }));
    } else {
      const inputs = plan.fields.map((f) => control(f));
      section.append(...inputs.map((i) => i.view));
      const values = (): { ok: boolean; value: unknown } => {
        const out: Record<string, unknown> = {};
        let ok = true, single: unknown;
        for (const [i, input] of inputs.entries()) {
          const { error, value } = input.read();
          if (error) { if (ok) input.focus(); ok = false; }
          else if (plan.fields[i]!.name === null) single = value;
          else if (value !== undefined) Object.defineProperty(out, plan.fields[i]!.name!, { value, enumerable: true, configurable: true, writable: true });
        }
        return { ok, value: plan.fields[0]?.name === null ? single : out };
      };
      if (plan.kind === 'question') {
        button('Send answer', () => { const v = values(); return v.ok ? { interruptId: r.id, status: 'resolved', payload: v.value } : null; });
        button('Cancel', () => ({ interruptId: r.id, status: 'cancelled' }));
      } else {
        const edit = plan.edits && call ? this.#editor(args, section) : null;
        button('Deny', () => {
          if (plan.bare) return { interruptId: r.id, status: 'resolved', payload: false };
          const v = inputs.length ? values() : { ok: true, value: {} };
          // A denial never waits for the other fields.
          return { interruptId: r.id, status: 'resolved', payload: { ...(v.ok ? v.value as object : {}), approved: false } };
        });
        const approve = button('Approve', () => {
          if (plan.bare) return { interruptId: r.id, status: 'resolved', payload: true };
          const v = values();
          if (!v.ok) return null;
          const edited = edit?.();
          if (edited && 'error' in edited) return fail(edited.error);
          return { interruptId: r.id, status: 'resolved', payload: { ...(v.value as object), approved: true, ...(edited?.args ? { editedArgs: edited.args } : {}) } };
        });
        approve.disabled = missing;
        if (missing) approve.dataset.blocked = '';
      }
    }
    section.append(problem, actions);
    return section;
  }

  /** Lets the reader change the inputs. The change shows as a diff, and only valid edits are sent. */
  #editor(original: string, section: HTMLElement): () => { args: object | null } | { error: string } {
    const reason = inexact(original);
    if (reason) { section.append(h('p', { class: 'hint' }, `These inputs can’t be edited here. ${reason}`)); return () => ({ args: null }); }
    const area = h('textarea', { class: 'edit', rows: String(Math.min(original.split('\n').length + 1, 16)), spellcheck: 'false', 'aria-label': 'Edited inputs, as JSON' });
    area.value = original;
    const changes = h('div', { hidden: '' }, h('h3', {}, 'Your changes'));
    const box = h('div', { hidden: '' }, area, changes);
    const open = h('button', { type: 'button', 'aria-expanded': 'false' }, 'Edit inputs');
    open.addEventListener('click', () => { box.hidden = false; open.hidden = true; area.focus(); });
    area.addEventListener('input', () => {
      changes.hidden = area.value === original;
      const old = changes.querySelector('blood-diff');
      if (old) Object.assign(old, { newText: area.value });
      else changes.append(diff(original, area.value));
    });
    section.append(h('div', { class: 'actions' }, open), box);
    return () => {
      if (area.value === original) return { args: null };
      let args: unknown;
      try { args = JSON.parse(area.value); } catch { return { error: 'Your edited inputs are not valid JSON.' }; }
      if (typeof args !== 'object' || args === null || Array.isArray(args)) return { error: 'The inputs must be a JSON object.' };
      const why = inexact(area.value);
      return why ? { error: why } : { args };
    };
  }

  /** A button that ignores Enter and clicks that arrive before the reader could have seen it. */
  #button(label: string, act: () => void): HTMLButtonElement {
    const b = h('button', { type: 'button' }, label);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.repeat) e.preventDefault(); });
    b.addEventListener('click', () => {
      if (performance.now() < this.#readyAt) return;
      const locked = this.#locked();
      if (locked) this.#lock(locked); else act();
    });
    return b;
  }

  #answer(id: string, entry: ResumeEntry): void {
    this.#answers.set(id, entry);
    if (this.#requests.length === 1) this.#send(); else this.#update();
  }

  #update(): void {
    const send = this.view.querySelector<HTMLButtonElement>('.send');
    if (send) send.disabled = this.#answers.size < this.#requests.length;
  }

  #send(): void {
    if (this.#locked() || this.#answers.size < this.#requests.length) return;
    this.#answered.add(this.#key);
    clearTimeout(this.#timer);
    this.#lock('Answer sent.');
    this.emit('blood-response', { resume: this.#requests.map((r) => this.#answers.get(r.id)!) });
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function diff(oldText: string, newText: string): HTMLElement {
  void import('./diff.ts');
  // Set as properties even before the element's code has loaded; it picks them up then.
  return Object.assign(document.createElement('blood-diff'), { oldText, newText });
}

// Anything outside these keywords needs the app's own form: guessing could send a wrong answer.
const PLAIN = new Set(['type', 'title', 'description', 'enum', 'oneOf', 'const', 'default', 'examples', 'minimum', 'maximum', 'minLength', 'maxLength', 'format', 'pattern', '$comment']);

function field(name: string | null, schema: Schema, required: boolean): Field | null {
  if (typeof schema !== 'object' || schema === null || Object.keys(schema).some((k) => !PLAIN.has(k))) return null;
  let choices: Field['choices'] = null;
  if (Array.isArray(schema.enum)) choices = schema.enum.map((value: unknown) => ({ value, label: String(value) }));
  else if (Array.isArray(schema.oneOf)) {
    if (!schema.oneOf.every((o: Schema) => o && typeof o === 'object' && 'const' in o)) return null;
    choices = schema.oneOf.map((o: Schema) => ({ value: o.const, label: String(o.title ?? o.const) }));
  }
  if (choices) return choices.length && choices.length <= MAX_CHOICES && choices.every((c) => typeof c.value !== 'object') ? { name, schema, required, choices } : null;
  return ['string', 'number', 'integer', 'boolean'].includes(schema.type) ? { name, schema, required, choices: null } : null;
}

/** Works out which form fits a request, from its reason and schema. */
export function planFor(r: Interrupt): Plan {
  const s = r.responseSchema;
  const decides = r.reason === 'tool_call' || r.reason === 'confirmation';
  if (!s || !Object.keys(s).length) return decides ? { kind: 'decision', bare: false, fields: [], edits: false } : { kind: 'custom' };
  if (s.type === 'boolean' && decides) return { kind: 'decision', bare: true, fields: [], edits: false };
  if (s.type !== 'object') {
    const only = field(null, s, true);
    return only ? { kind: 'question', fields: [only] } : { kind: 'custom' };
  }
  if (Object.keys(s).some((k) => !['type', 'title', 'description', 'properties', 'required', 'additionalProperties', '$schema', '$id'].includes(k))) return { kind: 'custom' };
  const all = Object.entries((s.properties ?? {}) as Record<string, Schema>);
  const decision = all.some(([k, v]) => k === 'approved' && v?.type === 'boolean');
  const required = new Set<string>(Array.isArray(s.required) ? s.required : []);
  const rest = all.filter(([k]) => !decision || (k !== 'approved' && k !== 'editedArgs'));
  const fields = rest.map(([k, v]) => field(k, v, required.has(k)));
  const covered = [...required].every((k) => Object.hasOwn(s.properties ?? {}, k));
  if (fields.includes(null) || fields.length > MAX_FIELDS || !covered || (!decision && !fields.length) || (decision && required.has('editedArgs'))) return { kind: 'custom' };
  return decision
    ? { kind: 'decision', bare: false, fields: fields as Field[], edits: all.some(([k]) => k === 'editedArgs') }
    : { kind: 'question', fields: fields as Field[] };
}

let ids = 0;
/** One form control. Nothing is chosen in advance, whatever the schema's `default` says. */
function control(f: Field): { view: HTMLElement; focus(): void; read(): { error?: string; value?: unknown } } {
  const id = `f${++ids}`, s = f.schema;
  const error = h('p', { class: 'error', id: `${id}e` });
  const name = h('span');
  addVisible(name, String(s.title ?? f.name ?? 'Your answer'));
  if (!f.required) name.append(' (optional)');
  const hint = h('p', { class: 'hint', id: `${id}h` });
  if (s.description) addVisible(hint, String(s.description));
  const view = h('fieldset');
  const about = `${id}h ${id}e`;
  const report = (input: HTMLElement, text: string) => { error.textContent = text; input.setAttribute('aria-invalid', String(!!text)); return text ? { error: text } : null; };

  const choices = f.choices ?? (s.type === 'boolean' ? [{ value: true, label: 'Yes' }, { value: false, label: 'No' }] : null);
  if (choices && choices.length <= 7) {
    const radios = choices.map((c, i) => { const r = h('input', { type: 'radio', name: id, value: String(i) }); return r; });
    view.setAttribute('aria-describedby', about);
    view.append(h('legend', {}, name), hint, ...choices.map((c, i) => { const text = h('span'); addVisible(text, c.label); return h('label', { class: 'choice' }, radios[i]!, text); }), error);
    return { view, focus: () => radios[0]!.focus(), read: () => {
      const i = radios.findIndex((r) => r.checked);
      return report(view, i < 0 && f.required ? 'Choose one.' : '') ?? { value: i < 0 ? undefined : choices[i]!.value };
    } };
  }
  if (choices) {
    const select = h('select', { id, 'aria-describedby': about }, h('option', { value: '' }, 'Choose…'), ...choices.map((c, i) => h('option', { value: String(i) }, c.label)));
    view.append(h('label', { for: id }, name), hint, select, error);
    return { view, focus: () => select.focus(), read: () => report(select, !select.value && f.required ? 'Choose one.' : '') ?? { value: select.value ? choices[+select.value]!.value : undefined } };
  }
  const numeric = s.type !== 'string';
  // A text area takes Enter as a new line, so typing can't send anything by accident.
  const input = numeric ? h('input', { id, type: 'number', step: s.type === 'integer' ? '1' : 'any', 'aria-describedby': about }) : h('textarea', { id, rows: '2', 'aria-describedby': about });
  view.append(h('label', { for: id }, name), hint, input, error);
  return { view, focus: () => input.focus(), read: () => {
    const text = input.value;
    if (input.validity.badInput) return report(input, 'Enter a number.')!;
    if (!text) return report(input, f.required ? 'This is needed.' : '') ?? { value: undefined };
    let problem = '';
    const value = numeric ? Number(text) : text;
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || (s.type === 'integer' && !Number.isInteger(value))) problem = 'Enter a whole number.';
      else if (value < (s.minimum ?? -Infinity)) problem = `Enter ${s.minimum} or more.`;
      else if (value > (s.maximum ?? Infinity)) problem = `Enter ${s.maximum} or less.`;
    } else if (value.length < (s.minLength ?? 0)) problem = `Enter at least ${s.minLength} characters.`;
    else if (value.length > (s.maxLength ?? Infinity)) problem = `Enter at most ${s.maxLength} characters.`;
    return report(input, problem) ?? { value };
  } };
}

define('blood-request', BloodRequest);

declare global {
  interface HTMLElementTagNameMap { 'blood-request': BloodRequest }
}

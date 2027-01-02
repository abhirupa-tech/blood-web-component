import { AgentryElement, define, h } from './shell/element.ts';
import { icon, iconCss } from './shell/icon.ts';
import './menu.ts';
import type { MenuItem } from './menu.ts';

/** What `agentry-send` carries. `command` is there when the text starts with one of your commands. */
export interface Draft { text: string; files: File[]; command?: string }
/** A command your app or agent understands. `name` is what follows the slash. */
export interface Command { name: string; text?: string }

const BUILT_IN = {
  files: { id: 'files', label: 'Add files or photos', icon: 'files' },
  commands: { id: 'commands', label: 'Slash commands', icon: 'commands', hint: '/' },
} as const satisfies Record<string, MenuItem>;

const css = `
${iconCss}:host { color: var(--_ink); background: var(--_card); border: 1px solid color-mix(in srgb, currentColor 22%, transparent); border-radius: calc(var(--_radius) * 1.375); box-shadow: var(--agentry-shadow, none); cursor: text; }
:host(:focus-within) { border-color: var(--_accent); outline: 2px solid var(--_accent); outline-offset: -2px; } /* inside, so no parent can cut it off */
textarea:focus-visible { outline: 0; }
.commands { position: absolute; } .commands::part(button) { display: none; }
.row { display: flex; align-items: flex-end; gap: .25em; padding: .4em; }
textarea { flex: 1; min-inline-size: 0; block-size: auto; max-block-size: 14em; padding: .35em .6em; border: 0; outline: 0; resize: none; field-sizing: content; font-size: .9375em; line-height: 1.45; }
textarea::placeholder { color: var(--_quiet); opacity: 1; }
.row button { flex: none; display: grid; place-items: center; inline-size: 2.125em; block-size: 2.125em; padding: 0; border-color: transparent; }
.row .main, .row .main:hover:not(:disabled) { color: var(--_on-accent); background: var(--_accent); }
.row .main:disabled { color: var(--_quiet); background: var(--_soft); cursor: default; }
.stop .icon { fill: currentColor; }
ul { display: flex; flex-wrap: wrap; gap: .4em; margin: 0; padding: .6em .6em 0; list-style: none; font-size: .8125em; }
li { display: flex; align-items: center; min-inline-size: 0; max-inline-size: 100%; padding-inline: .9em .2em; background: var(--_soft); border-radius: var(--_pill); }
bdi { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-inline-size: 18em; }
li button { flex: none; display: grid; place-items: center; inline-size: 2em; block-size: 2em; padding: 0; border: 0; }
.notice { margin: 0; padding: 0 1em .6em; } .notice:empty { display: none; }
/* Smaller text makes iPhones zoom in when you tap it. */
@media (pointer: coarse) { textarea { font-size: max(16px, 1em); } .row button { inline-size: 2.75em; block-size: 2.75em; } .row { align-items: center; } }
@media (forced-colors: active) { li, .row .main { border: 1px solid; } }
`;

/** A chat input. It never sends anything itself: your app listens for `agentry-send`. */
export class AgentryComposer extends AgentryElement {
  #text = h('textarea', { part: 'input', rows: '1', 'aria-label': 'Message', placeholder: 'Message' });
  #picker = h('input', { type: 'file', multiple: '', hidden: '' });
  #attach = h('button', { type: 'button', part: 'attach', 'aria-label': 'Attach files', title: 'Attach files', hidden: '' }, icon('M12 5v14M5 12h14'));
  #menu = h('agentry-menu', { part: 'menu', hidden: '' });
  #slash = h('agentry-menu', { class: 'commands', part: 'commands', hidden: '' });
  #said = h('span', { class: 'sr', 'aria-live': 'polite' });
  #send = h('button', { class: 'main', type: 'button', part: 'send', 'aria-label': 'Send', title: 'Send' }, icon('M12 19V5m-6 6 6-6 6 6'));
  #stop = h('button', { class: 'main stop', type: 'button', part: 'stop', 'aria-label': 'Stop', title: 'Stop', hidden: '' }, icon('M8 8h8v8H8Z'));
  #list = h('ul', { part: 'files', 'aria-label': 'Attached files', hidden: '' });
  #notice = h('p', { class: 'notice', part: 'notice', role: 'status' });
  #files: File[] = [];
  #attaching = false;
  #choices: readonly ('files' | 'commands' | MenuItem)[] = [];
  #commands: readonly Command[] = [];

  constructor() {
    super(css);
    this.view.append(this.#list, h('div', { class: 'row' }, this.#attach, this.#menu, this.#text, this.#stop, this.#send), this.#notice, this.#picker, this.#slash, this.#said);
    this.#text.addEventListener('input', () => { this.#draw(); this.#suggest(); });
    this.#text.addEventListener('blur', () => this.#slash.hide());
    this.#menu.addEventListener('agentry-pick', (e) => {
      const { id } = (e as CustomEvent<MenuItem>).detail;
      if (id !== 'files' && id !== 'commands') return; // your own lines go on to your app
      e.stopPropagation();
      if (id === 'files') return this.#picker.click();
      this.value = '/';
      this.#text.focus();
      this.#suggest();
    });
    this.#slash.addEventListener('agentry-pick', (e) => {
      e.stopPropagation();
      this.value = `/${(e as CustomEvent<MenuItem>).detail.id} `;
      this.#text.focus();
      this.#text.setSelectionRange(this.value.length, this.value.length);
    });
    this.#text.addEventListener('keydown', (e) => this.#onKey(e));
    this.#send.addEventListener('click', () => this.#submit());
    // The second half of a double click on Send lands here.
    this.#stop.addEventListener('click', (e) => { if (e.detail < 2) this.emit('agentry-stop', null); });
    this.#attach.addEventListener('click', () => this.#picker.click());
    this.#picker.addEventListener('change', () => { this.#add(this.#picker.files); this.#picker.value = ''; this.#text.focus(); });
    this.#text.addEventListener('paste', (e) => {
      const data = e.clipboardData;
      // Spreadsheets and documents copy a picture along with their text.
      if (this.attach && data?.files.length && !data.getData('text/plain')) { e.preventDefault(); this.#add(data.files); }
    });
    this.addEventListener('dragover', (e) => { if (this.attach && e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    this.addEventListener('drop', (e) => { if (this.attach && e.dataTransfer?.files.length) { e.preventDefault(); this.#add(e.dataTransfer.files); } });
    this.view.addEventListener('click', (e) => { if (!(e.target as Element).closest('button, textarea, li, agentry-menu')) this.#text.focus(); });
    this.#draw();
  }

  connectedCallback(): void { this.upgrade('value', 'files', 'placeholder', 'label', 'attach', 'accept', 'menu', 'commands', 'working'); this.#draw(); }

  /** The text being written. */
  get value(): string { return this.#text.value; }
  set value(text: string) { this.#text.value = String(text ?? ''); this.#draw(); }

  /** The files that will be sent. */
  get files(): readonly File[] { return this.#files; }
  set files(files: readonly File[]) { this.#files = [...(files ?? [])]; this.#show(); }

  get placeholder(): string { return this.#text.placeholder; }
  set placeholder(text: string) { this.#text.placeholder = String(text ?? ''); }

  /** The box's name for screen readers. */
  get label(): string { return this.#text.getAttribute('aria-label')!; }
  set label(label: string) { this.#text.setAttribute('aria-label', String(label || 'Message')); }

  /** Lets people add files, by button, paste or drop. Off by default, so no file is taken that your app would ignore. */
  get attach(): boolean { return this.#attaching || this.#choices.some((c) => key(c) === 'files'); }
  set attach(attach: boolean) { this.#attaching = !!attach; this.#offer(); }

  /** The lines of the plus menu, in your order: `'files'`, `'commands'` and your own. Without any there is no menu. To change the words or icon of a built-in line, pass it as an item with the same `id`. */
  get menu(): readonly ('files' | 'commands' | MenuItem)[] { return this.#choices; }
  set menu(menu: readonly ('files' | 'commands' | MenuItem)[]) { this.#choices = [...(menu ?? [])]; this.#offer(); }

  /** Commands people can type after a slash. Your app provides them and carries them out. */
  get commands(): readonly Command[] { return this.#commands; }
  set commands(commands: readonly Command[]) { this.#commands = (commands ?? []).map((c) => ({ ...c })); this.#offer(); }

  /** Which files to take, written as for `<input accept>`. Check them on your server too. */
  get accept(): string { return this.#picker.accept; }
  set accept(accept: string) { this.#picker.accept = String(accept ?? ''); }

  /** Shows Stop in place of Send. */
  get working(): boolean { return !this.#stop.hidden; }
  set working(working: boolean) {
    const focused = this.view.activeElement;
    this.#stop.hidden = !working;
    this.#send.hidden = !!working;
    if (focused === this.#stop || focused === this.#send) this.#text.focus();
  }

  override focus(options?: FocusOptions): void { this.#text.focus(options); }

  /** One plus: a menu if there is something to choose, otherwise straight to the files. */
  #offer(): void {
    this.#menu.items = this.#choices.flatMap((c) => (key(c) === 'commands' && !this.#commands.length ? [] : typeof c !== 'string' ? [c] : Object.hasOwn(BUILT_IN, c) ? [BUILT_IN[c]] : []));
    this.#attach.hidden = !this.#attaching || !this.#menu.hidden;
  }

  /** Shows the commands that fit what follows the slash. */
  #suggest(): void {
    const typed = /^\/(\S*)$/.exec(this.value)?.[1]?.toLowerCase();
    const fit = typed === undefined ? [] : this.#commands.filter((c) => c.name.toLowerCase().startsWith(typed));
    this.#slash.items = fit.map((c) => ({ id: c.name, label: `/${c.name}`, ...(c.text && { note: c.text }) }));
    if (fit.length) this.#slash.show({ focus: false, mark: true, anchor: this });
    this.#tell(fit.length ? this.#slash.items[0] : undefined);
  }

  /** The focus stays in the text, so the marked command is read aloud this way. */
  #tell(item?: MenuItem): void {
    const all = this.#slash.items;
    this.#said.textContent = item ? `${item.label}${item.note ? `, ${item.note}` : ''}, ${all.findIndex((i) => i.id === item.id) + 1} of ${all.length}` : '';
  }

  #onKey(e: KeyboardEvent): void {
    if (this.#slash.open && !e.isComposing && e.keyCode !== 229) {
      const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (by || e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        if (by) this.#tell(this.#slash.move(by)); else this.#slash.pick();
        return;
      }
    }
    // 229 is an Enter that picks a word while typing Japanese or Chinese. On-screen keyboards have no Shift+Enter.
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229 || matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault();
    this.#submit();
  }

  #submit(): void {
    const text = this.value.trim(), files = [...this.#files];
    if (this.working || (!text && !files.length)) return;
    const first = /^\/(\S+)/.exec(text)?.[1], command = this.#commands.find((c) => c.name === first)?.name;
    const taken = this.emit<Draft>('agentry-send', { text, files, ...(command && { command }) }, true);
    if (taken) { this.value = ''; this.files = []; }
    this.#text.focus();
  }

  #add(files: FileList | null): void {
    const all = [...(files ?? [])], refused = all.filter((f) => !accepts(this.accept, f));
    this.files = [...this.#files, ...all.filter((f) => !refused.includes(f))];
    this.#notice.textContent = refused.length ? `This chat can’t take ${refused.map((f) => f.name).join(', ')}.` : '';
  }

  #show(): void {
    this.#list.replaceChildren(...this.#files.map((file, i) => {
      const remove = h('button', { type: 'button', 'aria-label': `Remove ${file.name}` }, icon('m7 7 10 10M17 7 7 17'));
      remove.addEventListener('click', () => {
        this.files = this.#files.filter((f) => f !== file);
        (this.#list.querySelectorAll('button')[Math.min(i, this.#files.length - 1)] ?? this.#text).focus();
      });
      return h('li', { title: file.name }, h('bdi', {}, file.name), remove);
    }));
    this.#list.hidden = !this.#files.length;
    this.#notice.textContent = '';
    this.#draw();
  }

  #draw(): void {
    this.#send.disabled = !this.value.trim() && !this.#files.length;
    if (CSS.supports('field-sizing', 'content')) return;
    this.#text.style.blockSize = 'auto';
    this.#text.style.blockSize = `${this.#text.scrollHeight}px`;
  }
}

/** Your app can name a built-in line itself, as `{ id: 'files', label: 'Upload a receipt' }`. */
const key = (line: string | MenuItem): string => (typeof line === 'string' ? line : line.id);

/** Whether a file fits an `accept` list. The picker checks this itself; paste and drop don't. */
function accepts(accept: string, { name, type }: File): boolean {
  const rules = accept.toLowerCase().split(',').map((r) => r.trim()).filter(Boolean);
  return !rules.length || rules.some((r) => (r[0] === '.' ? name.toLowerCase().endsWith(r) : r.endsWith('/*') ? type.startsWith(r.slice(0, -1)) : type === r));
}

define('agentry-composer', AgentryComposer);

declare global {
  interface HTMLElementTagNameMap { 'agentry-composer': AgentryComposer }
}

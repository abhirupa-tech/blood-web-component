import './markdown.ts';
import './message.ts';
import './reasoning.ts';
import './request.ts';
import './suggestions.ts';
import './thread.ts';
import './tool-call.ts';
import { createAgUiAdapter, type AgUiEvent, type AgUiHost } from './ag-ui.ts';
import type { AgentryMessage } from './message.ts';
import './composer.ts';
import type { Command, Draft } from './composer.ts';
import type { MenuItem } from './menu.ts';
import { AgentryElement, define, h } from './shell/element.ts';
import type { UrlPolicy } from './shell/policy.ts';

/** What your own tool component receives, as properties. `args` is null until the inputs are complete. */
export interface ToolView { name: string; status: string; args: unknown; result: unknown }

const css = `
:host { display: flex; flex-direction: column; flex: 1 1 auto; min-block-size: 0; gap: calc(var(--_space) * .75); contain: layout style; } /* the chat input's shadow reaches past the edge */
agentry-suggestions, agentry-composer { flex: none; }
.failed { margin: 0; font-size: .875em; color: var(--_danger); }
`;

/**
 * A whole chat in one tag. It only displays the conversation: your app listens for `agentry-send`, talks to
 * the agent, and passes the agent's AG-UI events to `handle`. Give it a height, or put it in a column with one.
 */
export class AgentryChat extends AgentryElement {
  #thread = h('agentry-thread', { part: 'thread' });
  #suggestions = h('agentry-suggestions', { part: 'suggestions' });
  /** Always the last thing in the thread. */
  #replies = h('agentry-suggestions', { part: 'replies' });
  #composer = h('agentry-composer', { part: 'composer' });
  /** The agent's message being written. Everything until the person's next message goes into it. */
  #turn: AgentryMessage | null = null;
  #adapter = this.#connect();
  #tools: Record<string, string> = {};
  #policy: UrlPolicy = {};
  #smooth = true;

  constructor() {
    super(css);
    this.#replies.label = 'Suggested replies';
    this.#thread.append(this.#replies);
    this.view.append(this.#thread, this.#suggestions, this.#composer);
    this.#composer.addEventListener('agentry-send', (e) => {
      e.stopPropagation();
      if (!this.#send((e as CustomEvent<Draft>).detail)) e.preventDefault();
    });
    this.#replies.addEventListener('agentry-suggest', (e) => {
      e.stopPropagation(); // your app hears `agentry-send`
      this.#thread.focus({ preventScroll: true }); // the pill is about to go; the chat input would open a phone's keyboard
      this.#send({ text: (e as CustomEvent<{ text: string }>).detail.text, files: [] });
    });
    this.#suggestions.addEventListener('agentry-suggest', (e) => {
      this.#composer.value = (e as CustomEvent<{ text: string }>).detail.text;
      this.#composer.focus();
    });
  }

  connectedCallback(): void { this.upgrade('urlPolicy', 'tools', 'label', 'suggestions', 'replies', 'placeholder', 'attach', 'accept', 'menu', 'commands', 'smooth', 'working'); }

  /** Shows one AG-UI event from your agent. */
  handle(event: AgUiEvent): void {
    if (event.type === 'RUN_STARTED' || event.type === 'RUN_ERROR') this.replies = []; // they answered what came before
    if (event.type === 'RUN_STARTED') { this.#answer(); this.working = true; }
    this.#adapter.handle(event);
    if (event.type === 'RUN_FINISHED' || event.type === 'RUN_ERROR') this.working = false;
    // The agent's own error text can hold details that aren't meant for the reader.
    if (event.type === 'RUN_ERROR') this.#answer().append(h('p', { class: 'failed', role: 'alert' }, 'The agent couldn’t finish. You can send your message again.'));
  }

  /** Adds a message, for example from a saved conversation. An agent's text is Markdown. Elements are added as they are. */
  add(from: 'agent' | 'user', ...content: (string | Node)[]): AgentryMessage {
    const message = h('agentry-message');
    message.from = from;
    message.append(...content.map((c) => (typeof c === 'string' && from === 'agent' ? Object.assign(this.#markdown(), { value: c }) : c)));
    if (this.#turn) this.#turn.working = false;
    this.#turn = null;
    this.replies = [];
    this.#replies.before(message);
    return message;
  }

  /** Removes the conversation, for a new one. */
  clear(): void {
    this.replies = [];
    this.#thread.replaceChildren(this.#replies);
    this.#turn = null;
    this.#adapter = this.#connect(); // late events of the old conversation find nothing to change
    this.working = false;
  }

  /** Suggested prompts. Picking one fills the chat input, for the person to check and send. */
  get suggestions(): readonly string[] { return this.#suggestions.suggestions; }
  set suggestions(list: readonly string[]) { this.#suggestions.suggestions = list; this.#offer(); }

  /**
   * Short answers to the latest message, four at most. Picking one sends it at once, as the person's message.
   * Set them after the message they answer: the next one removes them. Only your app can set them.
   */
  get replies(): readonly string[] { return this.#replies.suggestions; }
  set replies(list: readonly string[]) { this.#replies.suggestions = [...(list ?? [])].map(String).filter((text) => text.trim()).slice(0, 4); this.#offer(); }

  /** Shows Stop in place of Send. Follows the run's events, or set it yourself. */
  get working(): boolean { return this.#composer.working; }
  set working(working: boolean) {
    this.#composer.working = !!working;
    if (this.#turn) this.#turn.working = !!working;
    this.#offer();
  }

  get placeholder(): string { return this.#composer.placeholder; }
  set placeholder(text: string) { this.#composer.placeholder = text; }

  /** Lets people add files. Turn it on only if your app handles them. */
  get attach(): boolean { return this.#composer.attach; }
  set attach(attach: boolean) { this.#composer.attach = attach; }

  /** Which files to take, written as for `<input accept>`. */
  get accept(): string { return this.#composer.accept; }
  set accept(accept: string) { this.#composer.accept = accept; }

  /** The lines of the plus menu, in your order: `'files'`, `'commands'` and your own. Without any there is no menu. To change the words or icon of a built-in line, pass it as an item with the same `id`. */
  get menu(): readonly ('files' | 'commands' | MenuItem)[] { return this.#composer.menu; }
  set menu(menu: readonly ('files' | 'commands' | MenuItem)[]) { this.#composer.menu = menu; }

  /** Commands people can type after a slash. Your app provides them and carries them out. */
  get commands(): readonly Command[] { return this.#composer.commands; }
  set commands(commands: readonly Command[]) { this.#composer.commands = commands; }

  /** Lets arriving text flow in evenly and fade in, in messages that come after it. */
  get smooth(): boolean { return this.#smooth; }
  set smooth(smooth: boolean) { this.#smooth = !!smooth; }

  /** The conversation's name for screen readers. */
  get label(): string { return this.#thread.label; }
  set label(label: string) { this.#thread.label = label; }

  /** Which hosts links and images may use, in messages that come after it. Only your code can set this. */
  get urlPolicy(): UrlPolicy { return this.#policy; }
  set urlPolicy(policy: UrlPolicy) { this.#policy = structuredClone(policy ?? {}); }

  /** Your own components for some tools, as `{ get_weather: 'weather-card' }`. Each gets `name`, `status`, `args` and `result`. Keeping that data safe is your component's job. */
  get tools(): Record<string, string> { return this.#tools; }
  set tools(tools: Record<string, string>) { this.#tools = { ...tools }; }

  override focus(options?: FocusOptions): void { this.#composer.focus(options); }

  /** Shows the message, then tells your app. Takes it back if your app refuses it. */
  #send(draft: Draft): boolean {
    const replies = this.replies;
    // Shown first, so an answer your app adds at once lands below it.
    const message = this.add('user', [draft.text, ...draft.files.map((f) => `Attached: ${f.name}`)].filter(Boolean).join('\n'));
    const sent = this.emit('agentry-send', draft, true);
    if (sent) this.#thread.scrollToLatest();
    else { message.remove(); this.replies = replies; }
    return sent;
  }

  /** One row of pills at a time, as replies send and suggestions only fill the box. None while the agent works. */
  #offer(): void {
    this.#replies.hidden = this.working || !this.replies.length;
    this.#suggestions.hidden = this.working || !this.#replies.hidden || !this.suggestions.length;
  }

  #markdown() { const m = h('agentry-markdown'); m.urlPolicy = this.#policy; m.smooth = this.#smooth; return m; }

  #answer(): AgentryMessage {
    if (!this.#turn) { const turn = this.add('agent'); turn.working = this.working; this.#turn = turn; }
    return this.#turn!;
  }

  #connect() {
    const show = <T extends Node>(el: T): T => { this.#answer().append(el); return el; };
    const host: AgUiHost = {
      message: ({ role }) => {
        if (role === 'assistant') return show(this.#markdown());
        if (role !== 'user') return null; // instructions to the agent aren't part of the conversation
        const text = document.createTextNode('');
        this.add('user', text);
        return { append: (...chunks: string[]) => text.appendData(chunks.join('')), finish() {} };
      },
      reasoning: () => show(Object.assign(h('agentry-reasoning'), { urlPolicy: this.#policy, smooth: this.#smooth })),
      toolCall: ({ name = '' }) => {
        // `hasOwn`, because the agent picks the name: "constructor" must not find something else.
        const tag = Object.hasOwn(this.#tools, name) ? this.#tools[name]! : '';
        return tag ? plainData(show(document.createElement(tag) as HTMLElement & ToolView)) : show(Object.assign(h('agentry-tool-call'), { urlPolicy: this.#policy }));
      },
      request: () => show(h('agentry-request')),
    };
    return createAgUiAdapter(host);
  }
}

/** Passes a call to your component: complete inputs as data, never half a JSON text. */
function plainData(el: HTMLElement & ToolView): ReturnType<NonNullable<AgUiHost['toolCall']>> {
  el.args = null;
  return {
    set name(name: string) { el.name = name; }, get name() { return el.name; },
    set status(status: any) { el.status = status; }, get status() { return el.status as any; },
    set args(args: any) { try { el.args = JSON.parse(args); } catch { el.args = args; } }, get args() { return String(el.args); },
    set result(result: any) { el.result = result; }, get result() { return el.result as any; },
    appendArgs() {},
  };
}

define('agentry-chat', AgentryChat);

declare global {
  interface HTMLElementTagNameMap { 'agentry-chat': AgentryChat }
}

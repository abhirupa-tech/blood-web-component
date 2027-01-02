import { AgentryElement, define, h } from './shell/element.ts';
import { addVisible, hiddenCss } from './shell/hidden.ts';

const css = `
:host { font-size: .875em; line-height: 1.4; --_fill: var(--agentry-suggestion-background, transparent); }
ul { display: flex; flex-wrap: wrap; gap: calc(var(--_space) * .5); margin: 0; padding: 0; list-style: none; }
li { max-inline-size: 100%; }
button { max-inline-size: 100%; padding: .5em 1.1em; font-weight: 400; text-align: start; color: var(--agentry-suggestion-text, inherit); background: var(--_fill); border-color: var(--agentry-suggestion-border, color-mix(in srgb, currentColor 17%, transparent)); border-radius: var(--agentry-suggestion-radius, min(var(--_pill), 1.25em)); }
button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 6%, var(--_fill)); }
button:active:not(:disabled) { background: color-mix(in srgb, currentColor 12%, var(--_fill)); }
/* The page edge would cut off an outline drawn outside the button. */
button:focus-visible { outline-offset: -2px; }
@media (pointer: coarse) { button { min-block-size: 44px; } }
${hiddenCss}
`;

/** Suggested prompts as a row of buttons. It sends nothing: your app listens for `agentry-suggest`. */
export class AgentrySuggestions extends AgentryElement {
  #list = h('ul', { part: 'list', 'aria-label': 'Suggestions' });
  #suggestions: readonly string[] = [];

  constructor() {
    super(css);
    this.view.append(this.#list);
  }

  connectedCallback(): void { this.upgrade('label', 'suggestions'); if (!this.#suggestions.length) this.hidden = true; }

  /** The prompts. Write them yourself, or show your agent's: a person still checks the text before sending it. */
  get suggestions(): readonly string[] { return this.#suggestions; }
  set suggestions(list: readonly string[]) {
    this.#suggestions = [...(list ?? [])].map(String);
    this.hidden = !this.#suggestions.length;
    this.#list.replaceChildren(...this.#suggestions.map((text) => {
      const button = h('button', { type: 'button', part: 'suggestion' });
      addVisible(button, text);
      button.addEventListener('click', () => this.emit('agentry-suggest', { text }));
      return h('li', {}, button);
    }));
  }

  /** The list's name for screen readers. */
  get label(): string { return this.#list.ariaLabel!; }
  set label(label: string) { this.#list.ariaLabel = String(label || 'Suggestions'); }
}

define('agentry-suggestions', AgentrySuggestions);

declare global {
  interface HTMLElementTagNameMap { 'agentry-suggestions': AgentrySuggestions }
}

import { el } from './dom.js';

const sample = () => [
  el('agentry-message', { from: 'user' }, 'Can I still return order 1042?'),
  el('agentry-message', {}, 'Yes, until 20 January. Shall I start the return?'),
  el('agentry-suggestions', { suggestions: ['Yes', 'Wait', 'What does it cost?'] }),
  el('agentry-reasoning', { duration: 12, open: true, value: 'The order is 12 days old, so it can be refunded.\n\nChecking how the customer paid.' }),
  el('agentry-markdown', { value: 'Order **1042** qualifies for a refund under the [returns policy](https://example.com/returns). Run `refund` to send it.\n\n- [x] Check the date\n- [ ] Send the money' }),
  el('agentry-tool-call', { name: 'search_orders', status: 'done', args: { limit: 5, status: 'open' }, result: 'Found 2 orders.' }),
  Object.assign(el('agentry-request'), { requests: [{ id: 'theme', reason: 'input_required', message: 'How should I send it?', responseSchema: { type: 'object', properties: { method: { type: 'string', title: 'Method', enum: ['Card', 'Bank transfer'] } }, required: ['method'] } }] }),
  el('agentry-diff', { oldText: 'retries: 1\ntimeout: 30\n', newText: 'retries: 3\ntimeout: 30\n' }),
];
export default { title: 'Theming', parameters: { controls: { disable: true } } };

/** Elements inherit your page's font, and follow its light or dark mode. */
export const Default = { render: () => el('div', { className: 'lab chat' }, ...sample()) };

/** Both modes at once. `color-scheme` on any parent decides which one an element uses. */
export const LightAndDark = {
  name: 'Light and dark',
  render: () => el('div', { className: 'lab columns modes' }, ...['light', 'dark'].map((mode) => el('div', { className: `mode ${mode}` }, ...sample()))),
};

const PRESETS = {
  Ink: {}, Blue: { accent: '#2563eb' }, Violet: { accent: '#7c3aed' }, Teal: { accent: '#00796b' }, Crimson: { accent: '#b3123f' }, Amber: { accent: '#c77700' },
  Compact: { radius: 6, space: 0.75 }, Square: { radius: 0 }, Raised: { shadow: true, radius: 20 },
};
/** Colours with a picker each: what the label says, and its variable. */
const COLOURS = { agent: ['Agent’s messages', 'agent-background'], agentText: ['Agent’s text', 'agent-text'], user: ['Person’s messages', 'user-background'], userText: ['Person’s text', 'user-text'], pill: ['Pills', 'suggestion-background'], pillText: ['Pill text', 'suggestion-text'] };
const START = { accent: '', radius: 16, space: 1, shadow: false, ...Object.fromEntries(Object.keys(COLOURS).map((k) => [k, ''])) };
const SHADOW = '0 1px 2px rgb(0 0 0 / .12), 0 6px 20px rgb(0 0 0 / .08)';

/** Pick a preset or your own values, then copy the CSS into your app. */
export const ThemeBuilder = {
  name: 'Theme builder',
  render: () => {
    let theme = { ...START };
    const preview = el('div', { className: 'chat' }, ...sample());
    const code = el('pre', { className: 'code', tabIndex: 0 }), copied = el('span', { role: 'status' });
    const accent = el('input', { type: 'color', oninput: () => set({ accent: accent.value }) });
    const radius = el('input', { type: 'range', min: '0', max: '28', oninput: () => set({ radius: +radius.value }) });
    const space = el('input', { type: 'range', min: '0.6', max: '1.5', step: '0.05', oninput: () => set({ space: +space.value }) });
    const shadow = el('input', { type: 'checkbox', onchange: () => set({ shadow: shadow.checked }) });
    const colours = Object.fromEntries(Object.entries(COLOURS).map(([k]) => { const input = el('input', { type: 'color', oninput: () => set({ [k]: input.value }) }); return [k, input]; }));
    const presets = Object.entries(PRESETS).map(([name, values]) => el('button', { type: 'button', onclick: () => set({ ...START, ...values }, name) }, name));
    const set = (change, preset) => {
      theme = { ...theme, ...change };
      const css = {
        ...(theme.accent && { '--agentry-accent': theme.accent }), ...(theme.radius !== START.radius && { '--agentry-radius': `${theme.radius}px` }),
        ...(theme.space !== START.space && { '--agentry-space': `${theme.space}em` }), ...(theme.shadow && { '--agentry-shadow': SHADOW }),
        ...Object.fromEntries(Object.entries(COLOURS).filter(([k]) => theme[k]).map(([k, [, name]]) => [`--agentry-${name}`, theme[k]])),
      };
      for (const k of ['accent', 'radius', 'space', 'shadow', ...Object.values(COLOURS).map(([, name]) => name)]) preview.style.removeProperty(`--agentry-${k}`);
      for (const [k, v] of Object.entries(css)) preview.style.setProperty(k, v);
      accent.value = theme.accent || '#0f0f0f'; radius.value = theme.radius; space.value = theme.space; shadow.checked = theme.shadow;
      for (const [k, input] of Object.entries(colours)) input.value = theme[k] || (k.endsWith('Text') ? '#0f0f0f' : k === 'user' ? '#ebebee' : '#f2f5fc');
      for (const b of presets) b.setAttribute('aria-pressed', String(b.textContent === preset));
      const rules = Object.entries(css).map(([k, v]) => `  ${k}: ${v};`);
      code.textContent = rules.length ? `:root {\n${rules.join('\n')}\n}` : '/* The default theme needs no CSS. */';
      copied.textContent = '';
    };
    const copy = el('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(code.textContent); copied.textContent = 'Copied'; } catch { copied.textContent = 'Select the CSS to copy it.'; } } }, 'Copy CSS');
    set({}, 'Ink');
    return el('div', { className: 'lab' }, el('h1', {}, 'Theme builder'), el('p', {}, 'Switch light and dark in the toolbar above. The accent is adjusted in each mode, so text stays readable.'),
      el('div', { className: 'builder' },
        el('div', { className: 'panel' }, el('h2', {}, 'Your theme'), el('div', { className: 'chips', role: 'group', 'aria-label': 'Presets' }, ...presets),
          el('label', {}, 'Accent', accent), el('label', {}, 'Corners', radius), el('label', {}, 'Spacing', space), el('label', { className: 'check' }, shadow, 'Shadow'),
          el('details', {}, el('summary', {}, 'Messages and pills'), el('p', {}, 'These stay the same in light and dark, so choose the text with its background.'), ...Object.entries(COLOURS).map(([k, [label]]) => el('label', {}, label, colours[k]))),
          code, el('div', { className: 'chips' }, copy, copied)), preview));
  },
};

/** For anything else, style a named part. */
export const Parts = {
  render: () => el('div', { className: 'lab' }, el('style', {}, '.fancy::part(name) { text-transform: uppercase; letter-spacing: .08em; } .fancy::part(status) { font-weight: 700; }'),
    el('agentry-tool-call', { className: 'fancy', name: 'search_orders', status: 'done', args: { limit: 5 }, result: 'Found 2 orders.' })),
};

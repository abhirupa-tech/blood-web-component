import { el } from './dom.js';

const sample = () => [
  el('blood-markdown', { value: 'A reply with `code`, a [link](https://example.com) and\n\n> a quote.' }),
  el('blood-tool-call', { name: 'search_orders', status: 'done', args: { limit: 5 }, result: 'Found 2 orders.' }),
  el('blood-diff', { oldText: 'retries: 1\n', newText: 'retries: 3\n' }),
];
export default {
  title: 'Theming',
  args: { accent: '#7a3cff', radius: 12, border: '#b9a6e8', surface: '#f4f0ff' },
  argTypes: { accent: { control: 'color' }, border: { control: 'color' }, surface: { control: 'color' }, radius: { control: { type: 'range', min: 0, max: 24 } } },
};
/** Elements inherit your page's font, colours and light or dark mode. */
export const Default = { render: () => el('div', { className: 'lab' }, ...sample()), parameters: { controls: { disable: true } } };
/** Set `--blood-*` variables on the element or any parent. */
export const Variables = {
  render: ({ accent, radius, border, surface }) => {
    const box = el('div', { className: 'lab' }, ...sample());
    for (const [k, v] of Object.entries({ accent, border, surface, radius: `${radius}px` })) box.style.setProperty(`--blood-${k}`, v);
    if (document.documentElement.dataset.scheme === 'dark') for (const k of ['surface', 'accent']) box.style.removeProperty(`--blood-${k}`);
    return box;
  },
};
/** For anything else, style a named part. */
export const Parts = {
  render: () => el('div', { className: 'lab' }, el('style', {}, '.fancy::part(name) { text-transform: uppercase; letter-spacing: .08em; } .fancy::part(status) { font-weight: 700; }'),
    el('blood-tool-call', { className: 'fancy', name: 'search_orders', status: 'done', args: { limit: 5 }, result: 'Found 2 orders.' })),
};

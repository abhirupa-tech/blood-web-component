import { el, element } from './dom.js';

const sources = [
  { id: '1', title: 'Returns handbook', url: 'https://example.com/handbook' },
  { id: '2', title: 'Shipping times', url: 'https://help.example.org/shipping' },
  { id: '3', title: 'A link that isn’t safe', url: 'javascript:alert(1)' },
];
export default { title: 'Components/Sources', component: 'agentry-sources', render: element('agentry-sources'), args: { sources } };
export const Pills = {};
export const ManySources = {
  args: { sources: [
    ...sources.slice(0, 2),
    { id: '3', title: 'Warranty terms', url: 'https://example.net/warranty' },
    { id: '4', title: 'How refunds are paid', url: 'https://pay.example.com/refunds' },
    { id: '5', title: 'Consumer rights when buying online', url: 'https://law.example.org/consumer/online' },
    { id: '6', title: 'Damaged item form', url: 'https://example.com/forms/damaged' },
  ] },
};
export const WithCitations = {
  render: ({ sources }) => {
    const list = el('agentry-sources', { sources });
    const text = el('agentry-markdown', { sources, value: 'You have 30 days [1], and shipping takes a week [2]. Press a number.' });
    text.addEventListener('agentry-cite', (e) => list.show(e.detail.id));
    return el('div', { className: 'lab' }, text, list);
  },
};

import { el, element } from './dom.js';

const sources = [
  { id: '1', title: 'Returns handbook', url: 'https://example.com/handbook' },
  { id: '2', title: 'Shipping times', url: 'https://help.example.org/shipping' },
  { id: '3', title: 'A link that isn’t safe', url: 'javascript:alert(1)' },
];
export default { title: 'Components/Sources', component: 'blood-sources', render: element('blood-sources'), args: { sources } };
export const List = {};
export const WithCitations = {
  render: ({ sources }) => {
    const list = el('blood-sources', { sources });
    const text = el('blood-markdown', { sources, value: 'You have 30 days [1], and shipping takes a week [2]. Press a number.' });
    text.addEventListener('blood-cite', (e) => list.show(e.detail.id));
    return el('div', { className: 'lab' }, text, list);
  },
};

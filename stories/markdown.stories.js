import { el, element, type } from './dom.js';

const REPLY = `## Refund policy

You have **30 days** to return an item [1]. Refunds take *3 to 5 days*, and the full terms are on [our policy page](https://example.com/refunds).

| Item | Refund |
| --- | ---: |
| Unopened | 100% |
| Opened | 80% |

- [x] Checked your order
- [ ] Send the label

\`\`\`js
await refund({ order: 1042 });
\`\`\`
`;
const sources = [{ id: '1', title: 'Returns handbook', url: 'https://example.com/handbook' }];

export default { title: 'Components/Markdown', component: 'agentry-markdown', render: element('agentry-markdown'), args: { value: REPLY, sources } };

export const Reply = {};
export const Streaming = {
  render: ({ value, sources }) => {
    const m = el('agentry-markdown', { sources });
    const again = el('button', { type: 'button', onclick: () => { m.reset(); void type(m, value); } }, 'Stream again');
    void type(m, value);
    return el('div', { className: 'lab' }, again, m);
  },
};
export const Images = {
  args: { value: 'Images stay blocked until your app allows their host.\n\n![Office map](https://cdn.example.com/map.png)', sources: [] },
};
export const Stopped = { args: { value: 'The three main causes are:\n\n1. The cache was', incomplete: true, sources: [] } };

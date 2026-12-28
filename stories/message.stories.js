import { el } from './dom.js';

const render = ({ text, ...props }) => el('agentry-message', props, text);
export default { title: 'Components/Message', component: 'agentry-message', render, args: { from: 'user', text: 'Can I still return order 1042?' } };
export const FromAPerson = { name: 'From a person' };
export const FromTheAgent = {
  name: 'From the agent',
  args: { from: 'agent' },
  render: (props) => el('agentry-message', { from: props.from },
    el('agentry-markdown', { value: 'Yes. It was delivered **12 days ago**, and returns are open for 30.\n\n| Item | Refund |\n| --- | ---: |\n| Desk lamp | €40.50 |' }),
    el('agentry-tool-call', { name: 'get_order', status: 'done', args: { order: 1042 }, result: 'Delivered 12 days ago.' })),
};
export const Working = { args: { from: 'agent', working: true, text: '' } };

import { element } from './dom.js';

export default { title: 'Components/Plan', component: 'agentry-plan', render: element('agentry-plan') };
export const Working = { args: { steps: [{ label: 'Find the order', status: 'done', note: 'Order 1042' }, { label: 'Ask for approval', status: 'running', note: 'Waiting for you' }, { label: 'Send the refund' }] } };
export const Failed = { args: { steps: [{ label: 'Find the order', status: 'done' }, { label: 'Send the refund', status: 'failed', note: 'The bank refused it' }, { label: 'Tell the customer' }] } };

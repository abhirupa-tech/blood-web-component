import { el, element, type } from './dom.js';

const THOUGHTS = 'Reading **order 1042** from the shop.\n\nChecking whether it is inside the 30-day window.\n\nLooking for an earlier refund on the same order.';
export default { title: 'Components/Reasoning', component: 'agentry-reasoning', render: element('agentry-reasoning'), args: { value: THOUGHTS, duration: 12, open: true } };
export const Done = {};
export const Closed = { args: { open: false } };
export const Thinking = { render: ({ value }) => { const r = el('agentry-reasoning', { open: true }); void type(r, value, 4); return r; } };

import { el, element, type } from './dom.js';

const THOUGHTS = 'The customer asks about **order 1042**. I should look up the order first, then check whether it is inside the 30-day window.';
export default { title: 'Components/Reasoning', component: 'blood-reasoning', render: element('blood-reasoning'), args: { value: THOUGHTS, open: true } };
export const Done = {};
export const Closed = { args: { open: false } };
export const Thinking = { render: ({ value }) => { const r = el('blood-reasoning', { open: true }); void type(r, value, 4); return r; } };

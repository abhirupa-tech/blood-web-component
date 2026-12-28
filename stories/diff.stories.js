import { element } from './dom.js';

const oldText = `export function total(items) {
  let sum = 0;
  for (const item of items) {
    sum += item.price;
  }
  return sum;
}
`;
const newText = `export function total(items, discount = 0) {
  let sum = 0;
  for (const item of items) {
    sum += item.price * item.count;
  }
  return sum - discount;
}
`;
export default {
  title: 'Components/Diff', component: 'agentry-diff', render: element('agentry-diff'), args: { oldText, newText, mode: 'unified', context: 3 },
  argTypes: { mode: { control: 'inline-radio', options: ['unified', 'split'] } },
};
export const Unified = {};
export const Split = { args: { mode: 'split' } };
export const HiddenCharacters = { args: { oldText: 'if (role === "admin") {\n', newText: 'if (role === "admin\u200b") { // \u202echeck\n' } };

import { element } from './dom.js';

export default { title: 'Components/Composer', component: 'agentry-composer', render: element('agentry-composer'), args: { placeholder: 'Ask about an order', attach: true } };
export const Empty = {};
export const WithMenu = {
  name: 'With menu and commands',
  args: {
    menu: ['files', 'commands', { id: 'web', label: 'Search the web', icon: 'globe', checked: true }, { id: 'plugins', label: 'Plugins', icon: 'plugin', hint: 'Soon', disabled: true }],
    commands: [{ name: 'refund', text: 'Refund an order' }, { name: 'track', text: 'Find a parcel' }],
  },
};
export const WithFiles = {
  name: 'With files',
  args: { value: 'The lamp arrived broken. Here are some photos.' },
  render: (args) => Object.assign(element('agentry-composer')(args), { files: [new File([], 'lamp-front.jpg'), new File([], 'receipt.pdf')] }),
};
export const Working = { args: { working: true } };

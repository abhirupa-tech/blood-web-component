import { element } from './dom.js';

export default { title: 'Components/Menu', component: 'agentry-menu', render: element('agentry-menu'), args: { items: [
  { id: 'files', label: 'Add files or photos', icon: 'files' },
  { id: 'order', label: 'Add an order', note: 'Pick one from your shop', icon: 'search' },
  { id: 'web', label: 'Search the web', icon: 'globe', checked: true },
  { id: 'plugins', label: 'Plugins', icon: 'plugin', hint: 'Soon', disabled: true },
] } };
export const Closed = {};

import { element } from './dom.js';

export default { title: 'Components/Menu', component: 'agentry-menu', render: element('agentry-menu'), args: { items: [
  { id: 'files', label: 'Add files or photos', icon: 'files' },
  { id: 'photo', label: 'Take a photo', icon: 'camera' },
  { id: 'reply', label: 'Saved replies', note: 'Answers you use often', icon: 'text' },
  { id: 'plugins', label: 'Plugins', icon: 'plugin', hint: 'Soon', disabled: true },
] } };
export const Closed = {};

import { CALL_STATES } from '../site/src/catalog.js';
import { around } from '../site/src/dom.js';
import { el, element } from './dom.js';

/** The call, with what an app could show under it greyed out. */
const inChat = ({ result, ...args }) => {
  const state = CALL_STATES[args.status];
  return el('div', { className: 'call' }, element('agentry-tool-call')({ ...args, result: result ?? state.result }), around(state) ?? '');
};

export default {
  title: 'Components/Tool call', component: 'agentry-tool-call', render: inChat,
  args: { name: 'search_orders', status: 'done', args: { status: 'open', limit: 5 } },
  argTypes: { status: { control: 'select', options: ['running', 'waiting', 'done', 'failed'] } },
};
export const Done = {};
export const Running = { args: { status: 'running' } };
export const Waiting = { args: { status: 'waiting' } };
export const Failed = { args: { status: 'failed' } };
export const FileChange = { render: element('agentry-tool-call'), args: { name: 'edit_file', args: { path: 'config.yml' }, result: { oldText: 'retries: 1\n', newText: 'retries: 3\n' } } };

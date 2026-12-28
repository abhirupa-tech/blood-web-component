import { element } from './dom.js';

export default {
  title: 'Components/Tool call', component: 'agentry-tool-call', render: element('agentry-tool-call'),
  args: { name: 'search_orders', status: 'done', args: { customer: 'Ana', limit: 5 }, result: { markdown: 'Found **2** orders.' } },
  argTypes: { status: { control: 'select', options: ['running', 'waiting', 'done', 'failed'] } },
};
export const Done = {};
export const Running = { args: { status: 'running', result: undefined } };
export const Failed = { args: { status: 'failed', result: 'The order service did not answer.' } };
export const FileChange = { args: { name: 'edit_file', args: { path: 'config.yml' }, result: { oldText: 'retries: 1\n', newText: 'retries: 3\n' } } };

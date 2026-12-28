import { el, element } from './dom.js';

const approval = { type: 'object', properties: { approved: { type: 'boolean' }, editedArgs: { type: 'object' } }, required: ['approved'] };
export default {
  title: 'Components/Request', component: 'agentry-request',
  render: (args) => {
    const out = el('output', {}, 'No answer yet.');
    const request = element('agentry-request')(args);
    request.addEventListener('agentry-response', (e) => { out.textContent = `Your app receives: ${JSON.stringify(e.detail.resume)}`; });
    return el('div', { className: 'lab' }, request, out);
  },
};
export const Approval = {
  args: {
    toolCalls: [{ id: 't1', name: 'send_email', args: { to: 'team@example.com', subject: 'Weekly update', body: 'All on track.' } }],
    requests: [{ id: 'r1', reason: 'tool_call', toolCallId: 't1', message: 'Send the weekly update?', responseSchema: approval }],
  },
};
export const FileChange = {
  args: {
    toolCalls: [{ id: 't1', name: 'write_file', args: { path: 'config.yml' }, diff: { oldText: 'retries: 1\ntimeout: 30\n', newText: 'retries: 3\ntimeout: 30\n' } }],
    requests: [{ id: 'r1', reason: 'tool_call', toolCallId: 't1', responseSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] } }],
  },
};
export const Question = {
  args: {
    requests: [{ id: 'q1', reason: 'input_required', message: 'Which size should I order?', responseSchema: { type: 'object', required: ['size'], properties: { size: { title: 'Size', enum: ['Small', 'Large'] }, note: { type: 'string', title: 'Note' } } } }],
  },
};

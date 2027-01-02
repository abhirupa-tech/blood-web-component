import { el } from './dom.js';

export default { title: 'Components/Chat', component: 'agentry-chat', args: { placeholder: 'Ask about an order', attach: true, suggestions: ['Refund order 1042', 'Where is my order?'], replies: ['Yes', 'Wait', 'What does it cost?'] } };

/** A complete chat with a pretend agent, which answers through AG-UI events. */
export const Default = {
  render: (args) => {
    const chat = el('agentry-chat', { ...args, className: 'talk' });
    let turn = 0;
    chat.addEventListener('agentry-stop', () => { turn++; chat.handle({ type: 'RUN_FINISHED', outcome: { type: 'cancelled' } }); });
    chat.addEventListener('agentry-send', async () => {
      const mine = ++turn;
      chat.handle({ type: 'RUN_STARTED', threadId: 't', runId: `r${mine}` });
      for (const delta of 'Order **1042** arrived 12 days ago, so it can still be returned. This is a pretend agent, so it always says this.'.match(/\S+\s*/g)) {
        await new Promise((r) => setTimeout(r, 45));
        if (mine !== turn || !chat.isConnected) return;
        chat.handle({ type: 'TEXT_MESSAGE_CHUNK', messageId: `m${mine}`, role: 'assistant', delta });
      }
      chat.handle({ type: 'RUN_FINISHED', threadId: 't', runId: `r${mine}` });
      chat.replies = args.replies;
    });
    chat.add('user', 'Can I still return order 1042?');
    chat.add('agent', 'Yes, until **20 January**. Shall I start the return?');
    chat.replies = args.replies; // after the message they answer
    return chat;
  },
};

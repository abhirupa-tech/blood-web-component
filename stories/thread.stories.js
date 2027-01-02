import { el } from './dom.js';

export default { title: 'Components/Thread', component: 'agentry-thread' };

const REPLIES = [
  'Yes. Order **1042** was delivered 12 days ago, and returns are open for 30 days.\n\n1. Print the label from your order page.\n2. Pack the item with its receipt.\n3. Drop it off at any post office.\n\nThe refund arrives in **3 to 5 days** after we get it.',
  'This is a pretend agent, so it only knows a few replies. The layout is real, though:\n\n- Your messages sit on the right.\n- Replies use the full width, so tables and code have room.\n- Scroll up while I write, and the page stays where you are.\n\n```js\nthread.scrollToLatest();\n```',
];

/** A whole conversation with a pretend agent. Send something, scroll up while it answers, or press Stop. */
export const Chat = {
  render: () => {
    const thread = el('agentry-thread'), composer = el('agentry-composer', { placeholder: 'Ask about an order', attach: true });
    const say = (from, ...content) => { const m = el('agentry-message', { from }, ...content); thread.append(m); return m; };
    const pills = el('agentry-suggestions', { label: 'Suggested replies' });
    const offer = (...suggestions) => { pills.suggestions = suggestions; thread.append(pills); };
    let turn = 0;
    composer.addEventListener('agentry-stop', () => { turn++; });
    pills.addEventListener('agentry-suggest', (e) => void send(e.detail.text));
    composer.addEventListener('agentry-send', (e) => void send(e.detail.text, e.detail.files));
    const send = async (text, files = []) => {
      const mine = ++turn;
      pills.remove();
      say('user', [text, ...files.map((f) => `Attached: ${f.name}`)].filter(Boolean).join('\n'));
      const reply = el('agentry-markdown'), message = say('agent', reply);
      message.working = composer.working = true;
      thread.scrollToLatest();
      const words = REPLIES[mine % REPLIES.length].match(/\S+\s*/g);
      await new Promise((r) => setTimeout(r, 700));
      for (const word of words) {
        if (mine !== turn || !thread.isConnected) break;
        reply.append(word);
        await new Promise((r) => setTimeout(r, 45));
      }
      reply.finish();
      message.working = composer.working = false;
      if (mine === turn) offer('How do I print the label?', 'Thanks');
    };
    say('user', 'Can I still return order 1042?');
    say('agent', el('agentry-tool-call', { name: 'get_order', status: 'done', args: { order: 1042 }, result: 'Delivered 12 days ago.' }), el('agentry-markdown', { value: REPLIES[0] }));
    offer('Start the return', 'Wait', 'What does it cost?');
    return el('div', { className: 'talk' }, thread, composer);
  },
};

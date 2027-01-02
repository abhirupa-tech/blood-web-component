import '../agentry-ui/chat.js';
import { lane } from './lane.js';

await lane(async (host) => {
  const chat = document.createElement('agentry-chat');
  chat.smooth = false; // the fade-in takes time on purpose, and this measures speed
  host.append(chat);
  const run = { threadId: 't', runId: 'r' };
  const shown = () => chat.shadowRoot.querySelectorAll('agentry-markdown');
  // The parser is loaded before the race, as the others' code is.
  chat.add('agent', 'Ready');
  while (!shown()[0].shadowRoot.querySelector('p')) await new Promise((r) => setTimeout(r, 20));
  chat.clear();
  return {
    clear() { chat.clear(); },
    start(question) {
      chat.add('user', question);
      chat.handle({ type: 'RUN_STARTED', ...run });
      chat.handle({ type: 'TEXT_MESSAGE_START', messageId: 'm', role: 'assistant' });
      return {
        add(delta) { chat.handle({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'm', delta }); },
        end() { chat.handle({ type: 'TEXT_MESSAGE_END', messageId: 'm' }); chat.handle({ type: 'RUN_FINISHED', ...run }); },
      };
    },
    text: () => shown()[0]?.shadowRoot.querySelector('.content')?.lastElementChild?.textContent ?? '',
  };
});

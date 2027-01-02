// One conversation, taken apart: every tile is a real component, and they react to each other.
import './agentry-ui/index.js';
import { $, el, latest, type } from './dom.js';
import './race.js';

const TEXT = '### Order 1042 can be refunded\n\nIt arrived **12 days ago**, and returns are open for 30 days [1].\n\n| Item | Paid |\n| --- | ---: |\n| Coat hook | €25 |\n| Tea set | €15 |\n\nThe full **€40** goes back to the original card.';
const SOURCES = [{ id: '1', title: 'Returns policy', url: 'https://example.com/returns' }, { id: '2', title: 'Order 1042', url: 'https://shop.example.com/orders/1042' }];
const set = (id, props) => Object.assign($(`#${id}`), props);
const streaming = latest();
let asked = 0, said = 'Refund order 1042, please';

document.addEventListener('agentry-link', (e) => e.preventDefault()); // the example's addresses lead nowhere

set('reply', { sources: SOURCES, value: TEXT });
$('#reply').addEventListener('agentry-cite', (e) => $('#sources').show(e.detail.id));
$('#replay').addEventListener('click', () => { $('#reply').reset(); void type($('#reply'), TEXT, streaming(), 2); });
set('sources', { sources: SOURCES });
set('reasoning', { value: 'The order is 12 days old and returns are open for 30. The customer paid by card, so the money goes back there.', duration: 12, open: true });
set('suggestions', { suggestions: ['Refund order 1042', 'Where is my order?', 'Change the address', 'Talk to a person'] });
$('#suggestions').addEventListener('agentry-suggest', (e) => { const box = $('#composer'); box.value = e.detail.text; box.focus({ preventScroll: true }); });
set('message', { from: 'user' });
set('composer', {
  placeholder: 'Ask about an order', attach: true,
  menu: ['files', 'commands', { id: 'web', label: 'Search the web', icon: 'globe', checked: true }, { id: 'plugins', label: 'Plugins', icon: 'plugin', hint: 'Soon', disabled: true }],
  commands: [{ name: 'refund', text: 'Refund an order' }, { name: 'track', text: 'Find a parcel' }, { name: 'summary', text: 'Sum up this conversation' }],
});
$('#composer').addEventListener('agentry-send', (e) => { said = e.detail.text; ask(); });
set('diff', { oldText: 'client: orders\nretries: 1\ntimeout: 30\nregion: eu\n', newText: 'client: orders\nretries: 3\ntimeout: 60\nregion: eu\n' });
set('json', { value: { order: { id: 1042, paid: 40, card: true }, returns: { days: 30 } } });
setTimeout(() => { for (const branch of $('#json').shadowRoot.querySelectorAll('details details')) branch.open = true; }, 50); // branches are made when their parent opens
set('table', { src: 'orders.csv', sort: { column: 3, descending: true } });
$('#request').addEventListener('agentry-response', (e) => show(e.detail.resume[0].payload?.approved ? 'yes' : 'no'));
$('#again').addEventListener('click', ask);

/** Draws everything that depends on the answer. */
function show(answer) {
  const yes = answer === 'yes', no = answer === 'no';
  set('plan', { steps: [
    { label: 'Find the order', status: 'done', note: 'Order 1042' },
    { label: 'Check the returns policy', status: 'done', note: '12 of 30 days' },
    { label: 'Ask for approval', status: answer ? 'done' : 'running', note: yes ? 'Approved by you' : no ? 'You said no' : 'Waiting for you' },
    { label: 'Send the refund', status: yes ? 'done' : 'waiting', note: yes ? '€40 to the original card' : no ? 'Skipped' : '' },
    { label: 'Tell the customer', status: answer ? 'done' : 'waiting' },
  ] });
  set('call', { name: yes ? 'send_refund' : 'search_orders', status: 'done', args: yes ? { amount: 40 } : { order: 1042 }, result: yes ? 'Sent 40.00 EUR' : 'Found 1 order' });
  const say = (from, text) => el('agentry-message', { from }, text);
  const talk = [say('user', said), say('agent', 'I found it. Order 1042 can be refunded.')];
  if (answer) talk.push(say('user', yes ? 'Approved' : 'Rejected'), say('agent', yes ? 'Done. €40 is on its way back to the card.' : 'No problem. Nothing was sent.'));
  else talk.push(say('agent', 'Shall I send €40 to the original card?'));
  $('#thread').replaceChildren(...talk);
  $('#message').textContent = said;
  $('#again').hidden = !answer;
}

function ask() {
  const id = `r${++asked}`;
  set('request', { toolCalls: [{ id, name: 'send_refund', args: { order: 1042 } }], requests: [{ id, reason: 'tool_call', toolCallId: id, message: '€40', responseSchema: { type: 'object', properties: { approved: { type: 'boolean' } }, required: ['approved'] } }] });
  show('');
}
ask();
document.documentElement.dataset.ready = '';

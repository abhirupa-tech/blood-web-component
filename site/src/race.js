// Three chats answer the same question at the same time. Each runs in its own frame, so a busy one holds up the others as little as the browser allows.
import { $, calm, pause } from './dom.js';

/** How long the agent takes to send the whole answer. */
const SECONDS = 4;
/** Closer than this is too close to call. */
const TIE_MS = 50;

const race = $('#race'), play = $('#race-play'), send = $('#race-send'), pointer = $('.pointer', race), result = $('#race-result');
const lanes = [...race.querySelectorAll('.lane')].map((box) => ({ box, name: box.dataset.name, frame: $('iframe', box), state: $('.lane-state', box), ready: false, done: null }));
/** Whether Send was pressed, by the visitor or by the pointer. */
let sent = false;
let allReady;
const loaded = new Promise((r) => { allReady = r; });
const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;

new IntersectionObserver(([entry], watch) => {
  if (!entry.isIntersecting) return;
  watch.disconnect(); // the other two are large, so they load only when someone gets here
  for (const { frame } of lanes) frame.src = frame.dataset.src;
}, { rootMargin: '300px' }).observe(race);

addEventListener('message', ({ source, data }) => {
  const lane = lanes.find((l) => l.frame.contentWindow === source);
  if (!lane) return;
  if (data?.type === 'ready') {
    lane.ready = true;
    lane.state.textContent = 'Ready';
    if (lanes.every((l) => l.ready)) { send.disabled = false; result.textContent = 'Send gives all three the same answer at the same moment.'; race.dataset.ready = ''; allReady(); }
  }
  if (data?.type === 'done' && send.disabled && !lane.done) {
    lane.done = { ms: +data.ms, freeze: +data.freeze };
    lane.state.textContent = `All shown in ${seconds(lane.done.ms)}`;
    $('.lane-freeze', lane.box).textContent = `Longest freeze: ${Math.round(lane.done.freeze)} ms`;
    judge();
  }
});

/** Marks whichever is really first. Nothing here knows which one is ours. */
function judge() {
  const order = lanes.filter((l) => l.done).sort((a, b) => a.done.ms - b.done.ms), all = order.length === lanes.length;
  const close = order.length > 1 && order[1].done.ms - order[0].done.ms < TIE_MS;
  for (const l of lanes) l.box.classList.toggle('first', l === order[0] && !close);
  if (!all) return;
  send.disabled = false;
  $('span', send).textContent = 'Send again';
  const [a, b, c] = order;
  result.textContent = close ? `${a.name} and ${b.name} finished together on this device. ${c.name} took ${seconds(c.done.ms)}.` : `${a.name} finished first on this device: ${seconds(b.done.ms - a.done.ms)} before ${b.name} and ${seconds(c.done.ms - a.done.ms)} before ${c.name}.`;
}

send.addEventListener('click', () => {
  sent = true;
  send.disabled = true;
  result.textContent = 'The same answer is going to all three…';
  for (const l of lanes) {
    l.done = null;
    l.box.classList.remove('first');
    l.state.textContent = 'Answering…';
    $('.lane-freeze', l.box).textContent = '';
    l.frame.contentWindow.postMessage({ type: 'go', seconds: SECONDS }, '*'); // the frames are sandboxed, so they have no origin to name
  }
});

/** Brings in the three chats, then moves a drawn pointer from Play to Send and presses it. A visitor who presses Send first takes over. */
play.addEventListener('click', async () => {
  const middle = (node) => { const r = node.getBoundingClientRect(); return [r.x + r.width / 2 + scrollX, r.y + r.height / 2 + scrollY]; };
  const [fromX, fromY] = middle(play);
  race.classList.add('playing');
  $('#race-title').focus({ preventScroll: true }); // Play is gone, so the keyboard needs a place to go on from
  $('.stage', race).scrollIntoView({ block: 'start' });
  await Promise.all([loaded, pause(calm() ? 0 : 1100)]); // the chats and the question are in place by then
  if (sent) return;
  if (calm()) return send.click();
  const [toX, toY] = middle(pointer), dx = fromX - toX, dy = fromY - toY;
  await pointer.animate([
    { opacity: 0, transform: `translate(${dx}px, ${dy}px)` },
    { opacity: 1, transform: `translate(${dx}px, ${dy}px)`, offset: 0.15, easing: 'cubic-bezier(.5, 0, .2, 1)' },
    { opacity: 1, transform: 'none' },
  ], { duration: 1300, fill: 'forwards' }).finished;
  if (!sent) {
    send.classList.add('pressed');
    await pointer.animate([{ transform: 'none' }, { transform: 'scale(.82)' }, { transform: 'none' }], 260).finished;
    send.classList.remove('pressed');
    if (!sent) send.click();
  }
  pointer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 250, fill: 'both' });
});

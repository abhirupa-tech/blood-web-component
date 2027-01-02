// Three chats answer the same question at the same time. Each runs in its own frame, so a busy one holds up the others as little as the browser allows.
import { $ } from './dom.js';

/** How long the agent takes to send the whole answer. */
const SECONDS = 4;
/** Closer than this is too close to call. */
const TIE_MS = 50;

const race = $('#race'), send = $('#race-send'), result = $('#race-result');
const lanes = [...race.querySelectorAll('.lane')].map((box) => ({ box, name: box.dataset.name, frame: $('iframe', box), state: $('.lane-state', box), ready: false, done: null }));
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
    if (lanes.every((l) => l.ready)) { send.disabled = false; result.textContent = 'Press Send. All three get the same answer at the same moment.'; race.dataset.ready = ''; }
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

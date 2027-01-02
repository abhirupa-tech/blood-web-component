// "Under the hood": one reply, followed from the agent to the page.
import './agentry-ui/markdown.js';
import { calm, el, $, pause } from './dom.js';
import { ELEMENTS, engine } from './engine.js';
import { arrange, HTML, pieces } from './layout.js';
import { Atlas, fit, screen } from './scene.js';

const SAMPLE = '## Refund approved\n\nOrder 1042 arrived **12 days ago**.\n\n- €40 to the card\n- <script>steal()</script>';
/** What arrives last, to show how little has to change. */
const MORE = '\n\nSent just now.';
const LIMIT = 220, MOVE = 1000, SPREAD = 700;

const STEPS = [
  { title: 'Words arrive', text: 'Your agent sends its reply a few letters at a time. Nothing waits for the end: every piece goes through all the steps here, usually within one frame.' },
  { title: 'Into a sealed module', text: 'The text is copied as bytes into the memory of a WebAssembly module, written in Blood. The module imports nothing, so it can’t reach your page, your data or the network.' },
  { title: 'Out come instructions', text: 'The module reads the Markdown and answers with a list of numbers, such as “open a heading”. It never answers with HTML.' },
  { title: 'Checked against a list', text: `A thin TypeScript layer looks up every number in a fixed list of ${ELEMENTS.length} elements. Scripts, frames and forms aren’t on it. HTML in a reply was never an instruction, so it stays text.` },
  { title: 'The page is built', text: 'Each instruction creates one real element, and every letter lands in its place. Links and images wait until their address has been checked.' },
  { title: 'Only the change moves', text: 'When more text arrives, the module compares the new page with the last one and sends only what follows the first difference. Everything above it is left alone.' },
];

const canvas = $('#scene'), readout = $('#readout');
const blood = await engine();
await Promise.all(["500 50px 'Instrument Sans'", "700 50px 'Instrument Sans'", "400 40px 'DM Mono'"].map((f) => document.fonts.load(f)));
let gl = null;
try { gl = screen(canvas); } catch (error) { console.error(error); }
document.documentElement.classList.toggle('flat', !gl);

let text = SAMPLE, result, scene, atlas, step = 0, playing = 0, hot = new Set();
let camera = null, from = null, goal = null, began = 0, turned = 0, tipped = 0, asked = false;

/* Movement */
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const NUMBERS = ['x', 'y', 'z', 'w', 'h', 'deep', 'round', 'solid', 'pw', 'ph'];
function between(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b;
  const k = ease(t), out = { ...(k < 0.5 ? a : b) };
  for (const n of NUMBERS) out[n] = a[n] + (b[n] - a[n]) * k;
  out.colour = a.colour.map((c, i) => c + (b.colour[i] - c) * k);
  // A longer way goes higher, like a card being passed along.
  out.z += Math.sin(Math.PI * k) * Math.min(Math.hypot(b.x - a.x, b.y - a.y) * 0.14, 1.8);
  return out;
}
const aim = (s) => { const v = scene.views[s], c = { at: v.at, turn: v.turn, lift: v.lift }; return { ...c, far: fit(c, v.size, canvas.clientWidth / Math.max(canvas.clientHeight, 1)) }; };
const mix = (a, b, k) => ({ at: a.at.map((v, i) => v + (b.at[i] - v) * k), turn: a.turn + (b.turn - a.turn) * k, lift: a.lift + (b.lift - a.lift) * k, far: a.far + (b.far - a.far) * k });
const draw = () => { if (!asked && gl) { asked = true; requestAnimationFrame(frame); } };

const everything = () => [...scene.table, ...scene.things, ...scene.glass];
function frame(now) {
  asked = false;
  if (!scene) return;
  const since = now - began, k = Math.min(since / (MOVE + SPREAD * 0.5), 1);
  camera = mix(from, goal, ease(Math.max(k, 0)));
  for (const t of everything()) t.now = between(t.was, t.steps[step], (since - t.order * SPREAD) / MOVE);
  const shown = scene.things.filter((t) => t.now.w > 0.01).map((t) => (hot.has(t) ? { ...t.now, colour: [0.761, 0.318, 0.165], z: t.now.z + 0.25, solid: Math.max(t.now.solid, step > 3 ? 0 : 1) } : t.now));
  gl.draw([scene.table.map((t) => t.now), shown, scene.glass.map((t) => t.now).filter((t) => t.solid > 0.01)], { ...camera, turn: camera.turn + turned, lift: Math.min(Math.max(camera.lift + tipped, 0.35), 1.5) });
  if (since < MOVE + SPREAD) draw();
}

function go(next, { jump = false } = {}) {
  const t = performance.now();
  for (const thing of everything()) thing.was = jump ? thing.steps[next] : thing.now ?? thing.steps[step];
  step = next;
  goal = aim(step);
  from = jump || !camera ? goal : camera;
  began = jump || calm() ? t - 1e5 : t;
  hot = new Set();
  tell();
  draw();
}

/* What the page says about it: always the real values */
const line = (big, small) => el('p', { className: 'fact' }, el('b', {}, big), ` ${small}`);
const count = (n, one) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;
const row = (cells, pick) => {
  const r = el('tr', {}, ...cells.map((c, i) => el(i ? 'td' : 'th', i ? {} : { scope: 'row' }, c)));
  if (pick) { r.addEventListener('pointerenter', () => light(pick)); r.addEventListener('pointerleave', () => light(null)); }
  return r;
};
const light = (pick) => { hot = new Set(pick ? scene.things.filter(pick) : []); draw(); };
const grid = (head, rows) => el('div', { className: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Details' }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows)));

const TELL = [
  () => [line(count(pieces(text).length, 'piece'), `with ${count([...text].length, 'character')}`), el('p', { className: 'chips' }, ...pieces(text).map((p) => el('code', {}, p.replaceAll('\n', '↵'))))],
  () => {
    const bytes = new TextEncoder().encode(text);
    return [line(count(bytes.length, 'byte'), 'copied in'), line(String(blood.imports), 'ways out to the page or the network'), el('p', { className: 'bytes' }, [...bytes.slice(0, 64)].map((b) => b.toString(16).padStart(2, '0')).join(' ') + (bytes.length > 64 ? ' …' : ''))];
  },
  () => [line(count(result.first.list.length, 'instruction'), `in ${blood.time(text).toFixed(3)} ms on your device`),
    grid(['Number', 'Means', 'Text'], result.first.list.map((it, n) => row([String(it.word), it.op === 'text' ? 'text' : `${it.op} ${it.tag}`.trim(), it.text.replaceAll('\0', ' ')], (t) => t.instruction === n)))],
  () => {
    const used = [...new Set(result.first.list.filter((i) => i.tag).map((i) => i.number))], html = [...new Set(text.match(HTML) ?? [])].filter((h) => result.first.list.some((i) => i.text.includes(h)));
    return [line(`${used.length} of ${ELEMENTS.length}`, 'elements used'), grid(['In the reply', 'Becomes'], [
      ...html.map((h) => row([el('code', {}, h), 'plain text, not in the list'], (t) => t.marked)),
      ...used.map((n) => { const e = ELEMENTS[n - 1]; return row([`number ${n}`, `<${e.tag}>${e.kind ? `, as ${e.kind}` : ''}`], (t) => result.first.list[t.instruction]?.number === n && t.source === undefined); }),
    ])];
  },
  () => { const reply = el('agentry-markdown', { value: text }); return [el('p', { className: 'fact' }, 'The same reply in the real ', el('code', {}, '<agentry-markdown>'), ':'), el('div', { className: 'real' }, reply)]; },
  () => {
    const { patch, all } = result, reply = el('agentry-markdown', { className: 'grow' });
    reply.append(text);
    setTimeout(() => { reply.append(MORE); reply.finish(); }, calm() ? 0 : 900);
    return [line(count(patch.size, 'byte'), `sent, instead of ${count(all.size, 'byte')} for the whole page`), line(count(patch.kept, 'block'), 'left alone'), el('div', { className: 'real' }, reply)];
  },
];

function tell() {
  const s = STEPS[step];
  $('#step-title').textContent = s.title;
  $('#step-text').textContent = s.text;
  for (const b of $('#steps').querySelectorAll('button')) { if (+b.value === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }
  $('#back').disabled = step === 0;
  $('#next').disabled = step === STEPS.length - 1;
  readout.replaceChildren(...TELL[step]());
}

function load(value) {
  text = value;
  result = blood.run(text, MORE);
  atlas = new Atlas();
  scene = arrange(text, MORE, result, atlas);
  gl?.picture(atlas.canvas);
}

/* Controls */
const stop = () => { playing++; $('#play').textContent = 'Play'; $('#play').setAttribute('aria-pressed', 'false'); };
const choose = (n) => { stop(); go(Math.min(Math.max(n, 0), STEPS.length - 1)); };
async function play() {
  const mine = ++playing;
  $('#play').textContent = 'Pause';
  $('#play').setAttribute('aria-pressed', 'true');
  if (step === STEPS.length - 1) { go(0); await pause(2600); }
  while (mine === playing && step < STEPS.length - 1) { go(step + 1); await pause(4200); }
  if (mine === playing) stop();
}
$('#steps').append(...STEPS.map((s, i) => el('li', {}, el('button', { type: 'button', value: String(i), onclick: () => choose(i) }, s.title))));
$('#back').addEventListener('click', () => choose(step - 1));
$('#next').addEventListener('click', () => choose(step + 1));
$('#play').addEventListener('click', () => ($('#play').getAttribute('aria-pressed') === 'true' ? stop() : void play()));
const own = $('#own');
own.maxLength = LIMIT;
own.value = SAMPLE;
$('#own-form').addEventListener('submit', (e) => { e.preventDefault(); if (!own.value.trim()) return own.focus(); stop(); load(own.value); camera = null; go(0, { jump: true }); canvas.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); });
$('#own-reset').addEventListener('click', () => { own.value = SAMPLE; $('#own-form').requestSubmit(); });

// Drag, or use the arrow keys, to look around. Up and down stay free for scrolling on a phone.
let held = null;
canvas.addEventListener('pointerdown', (e) => { held = { x: e.clientX, y: e.clientY, turned, tipped }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!held) return; turned = Math.min(Math.max(held.turned + (e.clientX - held.x) * 0.006, -1.3), 1.3); if (e.pointerType === 'mouse') tipped = held.tipped + (e.clientY - held.y) * 0.004; draw(); });
for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { held = null; });
canvas.addEventListener('keydown', (e) => {
  const [a, b] = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key] ?? [];
  if (a === undefined) return;
  e.preventDefault();
  turned += a; tipped += b;
  draw();
});
canvas.addEventListener('dblclick', () => { turned = tipped = 0; draw(); });
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => { gl.open(); gl.picture(atlas.canvas); draw(); });
new ResizeObserver(() => { if (!scene) return; goal = aim(step); if (performance.now() - began > MOVE) from = goal; draw(); }).observe(canvas);

load(SAMPLE);
go(0, { jump: true });
// Out of sight, it stops, so it never slows down the live test further down.
new IntersectionObserver(([e]) => { if (!e.isIntersecting && $('#play').getAttribute('aria-pressed') === 'true') stop(); }).observe($('#under-the-hood'));
$('#under-the-hood').dataset.ready = '';

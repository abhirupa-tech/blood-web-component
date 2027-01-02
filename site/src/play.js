// The component pages. Controls and reference come from custom-elements.json, so a new property shows up by itself.
import './agentry-ui/index.js';
import manifest from '../../custom-elements.json';
import { COMPONENTS } from './catalog.js';
import { code, LANGS, styleVars } from './code.js';
import { $, around, el, latest, prose, pretend, type } from './dom.js';
import { colour } from './prism.js';
import sizes from 'site:sizes';

const ACCENTS = { Slate: '#5f6975', Sage: '#56705f', Blue: '#4a6a9c', Plum: '#835c85', Rust: '#c2512a' };
const STYLE = { accent: ACCENTS.Slate, radius: 16, space: 1, shadow: true };
const SPEC = Object.fromEntries(manifest.modules.map((m) => [m.declarations[0].tagName, m.declarations[0]]));
/** Set by code only, or read-only: no use as a control. */
const SKIP = new Set(['urlPolicy', 'files', 'tools', 'accept', 'columns']);
const words = (name) => name.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());

const run = latest(), stage = $('#stage'), out = $('#code');
let now, props, example, style = { ...STYLE }, lang = 'html', dark = false;

const spec = () => SPEC[`agentry-${now.name}`];

function build() {
  const node = el(`agentry-${now.name}`, {}, ...(now.children ?? []).map((c) => (Array.isArray(c) ? el(c[0], c[1], c[2]) : c)));
  Object.assign(node, props);
  if (now.tall) node.classList.add('tall');
  const heard = $('#heard');
  heard.textContent = '';
  for (const { name } of spec().events) node.addEventListener(name, (e) => {
    if (name === 'agentry-link') e.preventDefault(); // the example's addresses lead nowhere
    heard.textContent = `Your app hears ${name}${e.detail ? `: ${JSON.stringify(e.detail)}` : ''}`;
  });
  if (now.name === 'chat') {
    node.addEventListener('agentry-send', () => void answer(node, run()));
    node.addEventListener('agentry-stop', () => { run(); node.handle({ type: 'RUN_FINISHED', outcome: { type: 'cancelled' } }); });
  }
  if (now.name === 'composer') node.addEventListener('agentry-send', () => { node.value = ''; });
  example = node;
  stage.replaceChildren(node);
  surround();
}

/** What comes next in this state, under the example. */
function surround() {
  $('.around', stage)?.remove();
  const next = around(now.states?.[props.status]);
  if (next) stage.append(next);
}

function write() {
  const source = code(lang, now, props, style);
  colour(out, source, lang);
  out.dataset.source = source;
}

function restyle() {
  stage.classList.toggle('dark', dark);
  for (const k of ['accent', 'radius', 'space', 'shadow']) stage.style.removeProperty(`--agentry-${k}`);
  for (const [k, v] of Object.entries(styleVars(style))) stage.style.setProperty(k, v);
  for (const b of $('#accents').children) b.setAttribute('aria-pressed', String(b.value === style.accent));
  $('#radius').value = style.radius; $('#radius-now').textContent = `${style.radius}px`;
  $('#space').value = style.space; $('#space-now').textContent = `${Math.round(style.space * 100)}%`;
  $('#shadow').checked = style.shadow;
  for (const b of $('#scheme').children) b.setAttribute('aria-pressed', String((b.value === 'dark') === dark));
  address();
}

/** The link carries the component and its style. What someone types never goes in. */
function address() {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(style)) if (v !== STYLE[k]) q.set(k, k === 'accent' ? Object.keys(ACCENTS).find((n) => ACCENTS[n] === v).toLowerCase() : String(v));
  if (dark) q.set('scheme', 'dark');
  history.replaceState(null, '', `#${now.name}${q.size ? `?${q}` : ''}`);
  for (const a of document.querySelectorAll('#menu a')) a.href = `#${a.dataset.name}${q.size ? `?${q}` : ''}`;
}

const wip = (text) => el('span', { className: 'wip', title: 'Work in progress' }, text);
const number = (text, min, max, or) => (text !== null && text !== '' && +text >= min && +text <= max ? +text : or);
function read() {
  const [name, query = ''] = location.hash.slice(1).split('?'), q = new URLSearchParams(query);
  style = {
    accent: Object.entries(ACCENTS).find(([n]) => n.toLowerCase() === q.get('accent'))?.[1] ?? STYLE.accent,
    radius: number(q.get('radius'), 0, 28, STYLE.radius), space: number(q.get('space'), 0.6, 1.5, STYLE.space), shadow: q.get('shadow') !== 'false',
  };
  dark = q.get('scheme') === 'dark';
  return COMPONENTS.find((c) => c.name === name) ?? COMPONENTS.find((c) => c.name === 'tool-call');
}

function change(key, value) {
  const before = props.status;
  props = { ...props, [key]: value };
  run(); // a replay in progress would overwrite it
  example[key] = value;
  if (key === 'status' && now.states) {
    // The example's own result follows the status. One that someone typed stays.
    if (props.result === now.states[before].result) {
      props.result = example.result = now.states[value].result;
      $('#p-result').closest('.field').replaceWith(control(spec().members.find((m) => m.name === 'result')));
    }
    surround();
  }
  write();
}

function control({ name, type: { text: kind } = { text: '' }, description }) {
  const id = `p-${name}`, value = props[name] ?? example[name], help = el('p', { className: 'help', id: `${id}-help` }, ...prose(description ?? ''));
  const choices = kind.match(/^'[^']+'(?: \| '[^']+')+$/) ? kind.split(' | ').map((c) => c.slice(1, -1)) : null;
  if (kind === 'boolean') return el('div', { className: 'field' }, el('label', { className: 'switch', htmlFor: id }, words(name), el('input', { id, type: 'checkbox', checked: !!value, 'aria-describedby': help.id, onchange: (e) => change(name, e.target.checked) })), help);
  if (choices) {
    const pick = (b) => { change(name, b.value); for (const x of group.children) x.setAttribute('aria-pressed', String(x === b)); };
    const group = el('div', { className: 'choices', role: 'group', 'aria-label': words(name), 'aria-describedby': help.id }, ...choices.map((c) => el('button', { type: 'button', value: c, 'aria-pressed': String(c === value), onclick: (e) => pick(e.currentTarget) }, words(c))));
    return el('div', { className: 'field' }, el('span', { className: 'name', 'aria-hidden': 'true' }, words(name)), group, help);
  }
  const plain = kind === 'string', numeric = /^number( \| null)?$/.test(kind);
  const error = el('p', { className: 'bad', id: `${id}-bad`, role: 'status' });
  const show = plain ? value ?? '' : numeric ? value ?? '' : typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? '';
  const input = el(plain && !String(show).includes('\n') && String(show).length < 60 || numeric ? 'input' : 'textarea', { id, value: String(show), spellcheck: false, autocomplete: 'off', 'aria-describedby': `${help.id} ${error.id}`, oninput: () => {
    let next = input.value;
    if (numeric) next = next === '' ? null : +next;
    else if (!plain) {
      // Tool results and JSON may be plain text as well as data.
      try { next = JSON.parse(next); } catch { if (!/string|unknown/.test(kind) || /^\s*[[{]/.test(next)) { error.textContent = 'This isn’t complete JSON yet, so the example keeps its last value.'; return; } }
    }
    error.textContent = '';
    change(name, next);
  } });
  const offered = now.lines?.[name];
  if (offered) {
    // A switch for each line. The box below holds the same list, for changing the words.
    const key = (line) => line.id ?? line, title = (line) => line.label ?? { files: 'Add files or photos', commands: 'Slash commands' }[line];
    const has = (line) => props[name].some((l) => key(l) === key(line));
    const boxes = offered.map((line, i) => el('input', { id: `${id}-${i}`, type: 'checkbox', checked: has(line), onchange: (e) => {
      const keep = props[name].filter((l) => key(l) !== key(line)), rank = (l) => { const at = offered.findIndex((o) => key(o) === key(l)); return at < 0 ? offered.length : at; };
      change(name, e.target.checked ? [...keep, line].sort((a, b) => rank(a) - rank(b)) : keep);
      input.value = JSON.stringify(props[name], null, 2);
      error.textContent = '';
    } }));
    input.addEventListener('input', () => { if (!error.textContent) boxes.forEach((b, i) => { b.checked = has(offered[i]); }); });
    input.rows = 9;
    return el('div', { className: 'field', role: 'group', 'aria-label': words(name) }, el('span', { className: 'name', 'aria-hidden': 'true' }, words(name)), help,
      ...boxes.map((b, i) => el('label', { className: 'switch', htmlFor: b.id }, title(offered[i]), b)), el('label', { htmlFor: id, className: 'help' }, `${words(name)} as JSON. Change the words here, or add lines of your own.`), input, error);
  }
  if (input.localName === 'textarea') input.rows = Math.min(9, String(show).split('\n').length + 1);
  if (numeric) input.type = 'number';
  return el('div', { className: 'field' }, el('label', { htmlFor: id }, words(name)), input, error, help);
}

function open(next) {
  const moved = now && now !== next;
  now = next;
  props = structuredClone(now.props);
  run();
  document.title = `${now.title} – agentry-ui`;
  $('#title').textContent = now.title;
  $('#wip').hidden = !now.wip;
  $('#about').textContent = now.text;
  for (const a of document.querySelectorAll('#menu a')) { if (a.dataset.name === now.name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  build();
  const { members, events, cssParts } = spec(), fields = members.filter((m) => m.kind === 'field');
  $('#properties').replaceChildren(...fields.filter((m) => !m.readonly && !SKIP.has(m.name)).sort((a, b) => (b.name in props) - (a.name in props)).map(control));
  $('#replay').hidden = !now.stream && now.name !== 'chat';
  const size = sizes[now.name];
  $('#download').textContent = `${size} KB compressed${size > 90 ? ', including the Markdown parser' : ''}.`;
  $('#keys').textContent = now.keys;
  $('#tells').textContent = events.length ? `${events.map((e) => e.name).join(', ')}.` : 'Nothing. It only displays.';
  const row = (name, kind, text) => el('tr', {}, el('th', { scope: 'row' }, el('code', {}, name)), el('td', {}, el('code', {}, kind)), el('td', {}, ...prose(text ?? '')));
  $('#reference').replaceChildren(
    ...fields.map((m) => row(m.name, m.type.text, m.description)),
    ...members.filter((m) => m.kind === 'method').map((m) => row(`${m.name}(${(m.parameters ?? []).map((p) => p.name).join(', ')})`, 'method', m.description)),
    ...events.map((e) => row(e.name, 'event', e.description)),
    ...cssParts.map((p) => row(`::part(${p.name})`, 'part', p.description ?? 'For your own CSS.')));
  $('#reference').closest('details').open = false;
  write();
  restyle();
  if (moved) { scrollTo(0, 0); $('#title').focus({ preventScroll: true }); }
  if (now.name === 'chat') greet();
}

function greet() {
  example.add('user', 'Can I still return order 1042?');
  example.add('agent', 'Yes. It arrived **12 days ago**, and returns are open for 30 days. Shall I start the return?');
  example.replies = props.replies; // after the message they answer
}
async function answer(chat, still) { await pretend(chat, still); if (still()) chat.replies = props.replies; }

function replay() {
  const still = run();
  if (now.name === 'chat') { example.clear(); example.add('user', 'Can I still return order 1042?'); return void answer(example, still); }
  example[now.stream] = '';
  if (now.name === 'markdown') example.reset();
  void type(example, props[now.stream], still);
}

// The menu, the style controls and the code tabs stay; only their content changes.
for (const group of new Set(COMPONENTS.map((c) => c.group))) $('#menu').append(el('section', {}, el('h2', {}, group), el('ul', {}, ...COMPONENTS.filter((c) => c.group === group).map((c) => el('li', {}, el('a', { href: `#${c.name}`, 'data-name': c.name }, c.title, c.wip ? wip('WIP') : ''))))));
$('#accents').append(...Object.entries(ACCENTS).map(([name, value]) => el('button', { type: 'button', value, title: name, 'aria-label': name, className: `accent ${name.toLowerCase()}`, onclick: () => { style.accent = value; restyle(); write(); } })));
for (const k of ['radius', 'space']) $(`#${k}`).addEventListener('input', (e) => { style[k] = +e.target.value; restyle(); write(); });
$('#shadow').addEventListener('change', (e) => { style.shadow = e.target.checked; restyle(); write(); });
$('#reset').addEventListener('click', () => { style = { ...STYLE }; restyle(); write(); });
for (const b of $('#scheme').children) b.addEventListener('click', () => { dark = b.value === 'dark'; restyle(); });
$('#langs').append(...Object.entries(LANGS).map(([key, label]) => el('button', { type: 'button', value: key, 'aria-pressed': String(key === lang), onclick: (e) => { lang = key; for (const b of $('#langs').children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); write(); } }, label)));
$('#copy').addEventListener('click', async () => {
  const label = $('#copy span');
  try { await navigator.clipboard.writeText(out.dataset.source); label.textContent = 'Copied'; } catch { getSelection().selectAllChildren(out); label.textContent = 'Press Ctrl or ⌘ C'; }
  setTimeout(() => { label.textContent = 'Copy'; }, 1800);
});
$('#replay').addEventListener('click', replay);
// On a phone the two panels share one sheet.
for (const b of $('#sheet').children) b.addEventListener('click', () => { $('#panels').dataset.show = b.value; for (const x of $('#sheet').children) x.setAttribute('aria-pressed', String(x === b)); });
// Switches follow what someone does in the example itself.
stage.addEventListener('click', () => setTimeout(() => {
  for (const m of spec().members) { const box = $(`#p-${m.name}`); if (box?.type === 'checkbox' && box.checked !== example[m.name]) { box.checked = example[m.name]; props[m.name] = example[m.name]; write(); } }
}));
addEventListener('hashchange', () => open(read()));
open(read());
document.documentElement.dataset.ready = '';

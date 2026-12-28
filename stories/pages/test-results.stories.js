import { el } from '../dom.js';

export default { title: 'Test results', parameters: { controls: { disable: true } }, tags: ['!autodocs'] };

const table = (label, head, rows) => el('div', { className: 'scroll', tabindex: '0', role: 'region', 'aria-label': label },
  el('table', {}, el('thead', {}, el('tr', {}, ...head.map((t) => el('th', { scope: 'col' }, t)))), el('tbody', {}, ...rows)));
const row = (first, ...rest) => el('tr', {}, el('th', { scope: 'row' }, first), ...rest.map((c) => el('td', {}, c)));
const state = (ok, yes = '✓ Met', no = '✗ Missed') => el('span', { className: ok ? '' : 'missed' }, ok ? yes : no);
const load = (name) => fetch(`results/${name}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);

async function fill(page) {
  const [bench, tests, sizes] = await Promise.all(['bench', 'tests', 'sizes'].map(load));
  if (bench) {
    page.append(
      el('h2', {}, 'Speed targets'),
      el('p', {}, `Measured ${bench.date} on version ${bench.version}, commit ${bench.commit}. ${bench.browser}, ${bench.machine}. Phones are emulated: they copy the screen and slow the processor, but aren’t real devices.`),
      table('Speed targets', ['Measure', 'Result', 'Target', 'Status'], bench.targets.map((t) => row(t.name, t.value, t.goal, state(t.met)))),
      el('h2', {}, 'Streaming, updates a second'),
      table('Streaming', ['Setting', '<agentry-markdown>', `Streamdown ${bench.versions.streamdown}`, 'marked + DOMPurify', 'react-markdown'],
        bench.settings.map(({ id, label }) => row(label, ...['blood', 'streamdown', 'plain', 'react-markdown'].map((n) => String(bench.setups[n][id]?.updates ?? 'not run'))))));
  }
  if (sizes) page.append(el('h2', {}, 'Download budgets'), table('Download budgets', ['Element', 'Size', 'Budget', 'Status'], sizes.map((s) => row(s.entry, `${s.kb} KB`, `${s.limit} KB`, state(s.kb <= s.limit)))));
  if (tests) {
    page.append(el('h2', {}, 'Tests'), el('p', {}, `Run ${tests.date} on commit ${tests.commit}.`),
      table('Tests', ['Group', 'Test', ...tests.browsers], tests.tests.map((t) => row(t.group, t.title, ...tests.browsers.map((b) => {
        const r = t.results[b];
        return !r || r === 'skipped' ? 'not run' : state(r === 'passed', '✓ Passed', '✗ Failed');
      })))));
  } else page.append(el('h2', {}, 'Tests'), el('p', {}, 'No test results are included in this copy. The published Storybook shows the latest run.'));
}

export const TestResults = {
  render: () => {
    const page = el('div', { className: 'lab' }, el('h1', {}, 'Test results'), el('p', {}, 'The latest measured results, including missed targets.'));
    void fill(page);
    return page;
  },
};

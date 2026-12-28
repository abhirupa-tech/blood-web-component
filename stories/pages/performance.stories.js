import { el } from '../dom.js';

const SETUPS = { blood: '<agentry-markdown>', streamdown: 'Streamdown', plain: 'marked + DOMPurify' };
export default { title: 'Performance', parameters: { controls: { disable: true } }, tags: ['!autodocs'] };

/** Runs one setup in its own frame, so styles and scripts can't affect each other. */
async function measure(name, host) {
  const frame = el('iframe', { title: `Benchmark: ${SETUPS[name]}`, src: 'bench/frame.html', width: '1000', height: '400' });
  frame.style.cssText = 'inline-size:100%;border:0;background:white';
  host.replaceChildren(frame);
  await new Promise((r) => frame.addEventListener('load', r, { once: true }));
  const { contentWindow: w, contentDocument: d } = frame;
  if (name === 'streamdown') await new Promise((onload, onerror) => d.head.append(Object.assign(d.createElement('link'), { rel: 'stylesheet', href: 'out/streamdown.css', onload, onerror })));
  // Loaded inside the frame, so its timers and layout are the ones measured.
  await new Promise((onload, onerror) => d.head.append(Object.assign(d.createElement('script'), { type: 'module', src: 'measure-global.js', onload, onerror })));
  const m = w.measure, setup = await m.open(name);
  return { small: await m.show(setup, 4_000, 15), large: await m.show(setup, 100_000, 5), ...(await m.stream(setup)) };
}

export const Performance = {
  render: () => {
    const body = el('tbody'), stage = el('div'), status = el('p', { role: 'status' });
    const cells = {};
    for (const [name, label] of Object.entries(SETUPS)) {
      cells[name] = ['small', 'large', 'updates', 'worst', 'download'].map(() => el('td', { className: 'number' }, '–'));
      body.append(el('tr', {}, el('th', { scope: 'row' }, label), ...cells[name]));
    }
    void fetch('bench/out/download.json').then((r) => r.json()).then((d) => { for (const n in SETUPS) cells[n][4].textContent = d[n]; }, () => {});
    const start = el('button', { type: 'button', onclick: async () => {
      start.disabled = true;
      try {
        for (const [name, label] of Object.entries(SETUPS)) {
          status.textContent = `Measuring ${label}…`;
          const r = await measure(name, stage);
          ['small', 'large', 'updates', 'worst'].forEach((k, i) => { cells[name][i].textContent = r[k]; });
        }
        status.textContent = 'Done. Run it again to see how much the numbers vary.';
      } catch (e) { status.textContent = `The benchmark stopped: ${e.message ?? 'a file could not be loaded'}`; }
      stage.replaceChildren();
      start.disabled = false;
    } }, 'Run the benchmark in this browser');
    const head = ['Setup', 'Show 4 KB, ms', 'Show 100 KB, ms', 'Streaming, updates/s', 'Longest wait, ms', 'Download, KB'];
    return el('div', { className: 'lab' },
      el('h1', {}, 'Performance'),
      el('p', {}, 'Each setup shows the same Markdown: 4 KB and 100 KB at once, then 50 KB in 200 steps, one per frame. Your screen’s refresh rate is the ceiling for updates. It takes about half a minute, so keep this tab in view.'),
      start, status,
      el('div', { className: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Results' }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map((t, i) => el('th', { scope: 'col', className: i ? 'number' : '' }, t)))), body)),
      el('p', {}, 'Lower is better, except for updates. Streamdown runs its smallest build, with copy and download buttons off. Slower processors and phones are on the test results page.'),
      stage);
  },
};

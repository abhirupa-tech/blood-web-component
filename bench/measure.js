// The measurements, shared by the command line (run.mjs) and the Storybook performance page.
import { makeDoc } from './docs.js';

export const SETUPS = { blood: 'agentry-markdown', streamdown: 'Streamdown', plain: 'marked + DOMPurify', 'react-markdown': 'react-markdown' };

const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const frame = () => new Promise(requestAnimationFrame);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open(name, host = document.querySelector('#main')) {
  const { create } = await import(/* @vite-ignore */ new URL(`./out/${name}.js`, import.meta.url).href);
  const setup = await create(host);
  await setup.ready();
  return setup;
}

/** Median time from handing over the text to a laid-out page, in ms. */
export async function show(setup, bytes, rounds) {
  const doc = makeDoc(bytes), want = doc.match(/^## /gm).length, times = [];
  for (let i = 0; i < rounds + 2; i++) {
    setup.mount();
    const start = performance.now();
    setup.show(doc);
    document.body.offsetHeight;
    if (i >= 2) times.push(performance.now() - start); // two warm-ups
    if (setup.headings() !== want) throw new Error('Not all of the text was displayed.');
    setup.unmount();
    await pause(20);
  }
  return +median(times).toFixed(2);
}

/** Sends `bytes` of text in 200 steps, one per frame. `before` is already on the page. */
export async function stream(setup, bytes = 50_000, before = 0) {
  const doc = makeDoc(before + bytes), steps = 200, size = Math.ceil(bytes / steps), want = doc.match(/^## /gm).length;
  setup.mount();
  if (before) { setup.stream(doc.slice(0, before)); await frame(); await frame(); }
  await frame();
  const gaps = [], start = performance.now();
  let last = start;
  for (let i = 1; i <= steps; i++) {
    setup.stream(doc.slice(0, before + i * size));
    await frame();
    const now = performance.now();
    gaps.push(now - last);
    last = now;
  }
  setup.end();
  await pause(300);
  if (setup.headings() !== want) throw new Error('Not all of the text was displayed.');
  setup.unmount();
  return { updates: +((steps * 1000) / (last - start)).toFixed(1), worst: +Math.max(...gaps).toFixed(0) };
}

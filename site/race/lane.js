// Runs one chat. Every lane gets the same text, in the same pieces, at the same moments, and is timed the same way.
import { answer, END, QUESTION } from './answer.js';

const TEXT = answer();
/** Characters in each piece, about one word. */
const PIECE = 6;

/** `setup(host)` returns `start(question)` giving `{ add(piece), end() }`, `text()` and `clear()`. */
export async function lane(setup) {
  const chat = await setup(document.querySelector('#chat'));
  const tell = (message) => parent.postMessage(message, '*'); // nothing secret, and a sandboxed frame can't name its parent's origin
  let run = 0;
  addEventListener('message', async (e) => {
    if (e.source !== parent || e.data?.type !== 'go') return;
    const mine = ++run, { seconds } = e.data;
    await chat.clear();
    const reply = chat.start(QUESTION), start = performance.now();
    let sent = 0, last = start, freeze = 0;
    const frame = (now) => {
      if (mine !== run) return;
      if (now > start) freeze = Math.max(freeze, now - Math.max(last, start));
      last = now;
      if (sent < TEXT.length || !chat.text().includes(END)) return void requestAnimationFrame(frame);
      // One more frame, so the text is really on the screen.
      requestAnimationFrame((end) => { if (mine === run) tell({ type: 'done', ms: end - start, freeze: Math.max(freeze, end - last) }); });
    };
    requestAnimationFrame(frame);
    const feed = () => {
      if (mine !== run) return;
      const due = Math.min(TEXT.length, Math.ceil((((performance.now() - start) / 1000 / seconds) * TEXT.length) / PIECE) * PIECE);
      for (; sent < due; sent += PIECE) reply.add(TEXT.slice(sent, sent + PIECE));
      if (sent < TEXT.length) setTimeout(feed, 10); else reply.end();
    };
    feed();
  });
  tell({ type: 'ready' });
}

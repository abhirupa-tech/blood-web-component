import { Streamdown } from 'streamdown/core'; // its smallest build, which also shows raw HTML as text
import { react } from './react.js';

// `controls` is off because the other setups don't draw copy and download buttons.
export const create = react((h, text, streaming) => h(Streamdown, { mode: streaming ? 'streaming' : 'static', isAnimating: streaming, controls: false }, text));

import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { react } from './react.js';

const plugins = [remarkGfm];
export const create = react((h, text) => h('article', { className: 'prose' }, h(Markdown, { remarkPlugins: plugins }, text)));

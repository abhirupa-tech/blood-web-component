// Builds the landing page, the component pages and the live test into site-dist/. Run `npm run build` first.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer, QUESTION } from '../site/race/answer.js';
import { root } from './blood.mjs';
import { sizes } from './size.mjs';

const site = join(root, 'site'), out = join(root, 'site-dist'), modules = join(root, 'node_modules'), others = join(site, 'race/node_modules');
if (!existsSync(others)) throw new Error('The live test needs the other chats. Run: npm run site:install');
/** CopilotKit's whole chat without React, in KB, measured on Jan 2, 2027. */
const COPILOTKIT_KB = 710;
const kb = Object.fromEntries(sizes().map(({ entry, bytes }) => [entry, Math.round(bytes / 1024)]));
const version = (name) => JSON.parse(readFileSync(join(others, name, 'package.json'), 'utf8')).version;
const facts = { chat: kb.chat, chatShare: ((kb.chat / COPILOTKIT_KB) * 100).toFixed(1), question: QUESTION, answer: Math.round(Buffer.byteLength(answer()) / 1024), streamdownVersion: version('streamdown'), copilotVersion: version('@copilotkit/react-core') };
const fill = (text) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in facts)) throw new Error(`Nothing to fill in for ${k}`); return facts[k]; });

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'race'), { recursive: true });
mkdirSync(join(out, 'fonts'));
cpSync(join(root, 'dist'), join(out, 'agentry-ui'), { recursive: true, filter: (f) => !f.includes('/types') }); // the library, exactly as published
for (const f of ['index.html', 'components.html', 'under-the-hood.html', 'site.css']) writeFileSync(join(out, f), fill(readFileSync(join(site, f), 'utf8')));
for (const f of ['icon.svg', 'redirect.js']) cpSync(join(site, f), join(out, f));
cpSync(join(modules, '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2'), join(out, 'fonts/instrument-sans.woff2'));
cpSync(join(modules, '@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff2'), join(out, 'fonts/dm-mono.woff2'));

const items = ['Desk lamp', 'Oak shelf', 'Wool throw', 'Plant pot', 'Floor rug', 'Wall clock', 'Tea set', 'Coat hook'];
writeFileSync(join(out, 'orders.csv'), `Order,Item,Arrived,Paid\n${Array.from({ length: 1000 }, (_, i) => `${1042 - i},${items[(i * 5) % 8]},${12 + (i % 40)} days ago,${i ? 18 + ((i * 37) % 240) : 40}`).join('\n')}\n`);

const shared = { absWorkingDir: root, bundle: true, minify: true, format: 'esm', target: 'es2022', logLevel: 'error', legalComments: 'none', external: ['./agentry-ui/*', '../agentry-ui/*'], define: { 'process.env.NODE_ENV': '"production"' } };
await build({ ...shared, entryPoints: ['site/src/landing.js', 'site/src/play.js', 'site/src/hood.js'], outdir: out, plugins: [{ name: 'sizes', setup(b) { b.onResolve({ filter: /^site:sizes$/ }, () => ({ path: 'sizes', namespace: 'site' })); b.onLoad({ filter: /./, namespace: 'site' }, () => ({ loader: 'json', contents: JSON.stringify(kb) })); } }] });
const lanes = ['agentry', 'streamdown', 'copilotkit'];
await build({ ...shared, entryPoints: lanes.map((l) => `site/race/${l}.js`), outdir: join(out, 'race'), splitting: true, chunkNames: 'chunk-[hash]', loader: { '.woff2': 'empty', '.woff': 'empty', '.ttf': 'empty' } });

// Each library's own styles.
writeFileSync(join(out, 'race/in.css'), `@import "${join(modules, 'tailwindcss/index.css')}" source(none);\n@source "${others}/streamdown/dist/*.js";\n`);
execFileSync(process.execPath, [join(modules, '@tailwindcss/cli/dist/index.mjs'), '-i', join(out, 'race/in.css'), '-o', join(out, 'race/streamdown.css'), '--minify'], { stdio: 'ignore', cwd: root });
rmSync(join(out, 'race/in.css'));
cpSync(join(others, '@copilotkit/react-core/dist/v2/index.css'), join(out, 'race/copilotkit.css'));
cpSync(join(site, 'race/race.css'), join(out, 'race/race.css'));
writeFileSync(join(out, 'race/agentry.css'), '');

/** Where the site runs. Safari doesn't count a sandboxed frame's own site as 'self' when it downloads, so the frames name it. */
const HOSTS = 'https://abhirupa-tech.github.io http://localhost:4173';
// `connect-src` lets nothing out, so CopilotKit's usage reports don't leave the visitor's browser.
for (const l of lanes) writeFileSync(join(out, `race/${l}.html`), `<!doctype html>
<html lang="en" class="${l}"><head><meta charset="utf-8"><title>${l}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' ${HOSTS}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src data:">
<link rel="stylesheet" href="${l}.css"><link rel="stylesheet" href="race.css"><script type="module" src="${l}.js"></script></head><body><div id="chat"></div></body></html>
`);

/** The licence text, or its name where a package comes without the file. */
const licence = (name, dir) => {
  const file = ['LICENSE', 'LICENSE.md', 'license'].map((f) => join(dir, f)).find(existsSync), { version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return `${name} ${version}\n\n${file ? readFileSync(file, 'utf8') : `Licence: ${license}`}`;
};
writeFileSync(join(out, 'licences.txt'), [
  licence('agentry-ui', root), licence('Prism', join(modules, 'prismjs')), licence('Instrument Sans', join(modules, '@fontsource-variable/instrument-sans')), licence('DM Mono', join(modules, '@fontsource/dm-mono')),
  ...['react', 'react-dom', 'streamdown', 'rxjs', '@copilotkit/react-core', '@ag-ui/client'].map((n) => licence(n, join(others, n))),
].join(`\n\n${'-'.repeat(60)}\n\n`));

// Builds dist/. Usage: node scripts/build.mjs [wasm|js]
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { blood, root } from './blood.mjs';

const only = process.argv[2];
const dist = join(root, 'dist');
/** Blood workspace member to file name. */
const MODULES = { md: 'mdw', diff: 'diffw', table: 'tablew' };
/** The table exists for speed; the others are kept small. */
const OPT = { md: 'z', diff: 'z', table: '3' };
export const ENTRIES = ['index', 'markdown', 'sources', 'diff', 'reasoning', 'json', 'tool-call', 'request', 'table', 'message', 'composer', 'menu', 'thread', 'suggestions', 'plan', 'chat', 'ag-ui', 'a2ui/index']
  .filter((e) => existsSync(join(root, 'src', `${e}.ts`)));
const present = Object.entries(MODULES).filter(([, dir]) => existsSync(join(root, 'core', dir)));
mkdirSync(dist, { recursive: true });

/** Shortens the style sheets in the source, which esbuild leaves as they are. Quoted text and `${…}` stay untouched. */
const shortCss = (source) => source.replace(/(const (?:css|BASE|\w+Css) = `)([^`]*)`/g, (_, start, css) => start + css
  .replace(/\/\*[^]*?\*\//g, '')
  .replace(/'[^']*'|\s*\n\s*|\s*([{};,])\s*|: /g, (m, mark) => (m[0] === "'" ? m : mark ?? (m === ': ' ? ':' : ' ')))
  .replaceAll(';}', '}') + '`');

if (only !== 'js') {
  for (const [name, dir] of present) {
    const out = join(dist, `${name}.wasm`);
    await blood(['build', dir, '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '--opt', OPT[name], '--lto', 'full', '-o', out]);
    execFileSync(join(root, 'node_modules/.bin/wasm-opt'), [out, '-Oz', '--all-features', '--strip-debug', '--strip-producers', '-o', out], { stdio: 'inherit' });
    const bytes = readFileSync(out);
    const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes));
    if (imports.length) throw new Error(`${name}.wasm must import nothing, but imports ${JSON.stringify(imports)}`);
  }
}

if (only !== 'wasm') {
  const hashes = Object.fromEntries(Object.keys(MODULES).map((name) => {
    const file = join(dist, `${name}.wasm`);
    return [name, existsSync(file) ? `sha384-${createHash('sha384').update(readFileSync(file)).digest('base64')}` : ''];
  }));
  rmSync(join(root, 'dist/chunks'), { recursive: true, force: true }); // names change with their content
  await build({
    absWorkingDir: root,
    entryPoints: Object.fromEntries(ENTRIES.map((e) => [e.replace('/index', ''), `src/${e}.ts`])),
    outdir: 'dist',
    bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'none',
    chunkNames: 'chunks/[name]-[hash]',
    // `new URL('./md.wasm', import.meta.url)` sits in a shared chunk one folder down.
    plugins: [{ name: 'wasm-path', setup(b) {
      b.onLoad({ filter: /shell\/loader\.ts$/ }, () => ({ loader: 'ts', contents: readFileSync(join(root, 'src/shell/loader.ts'), 'utf8').replaceAll("'./", (m, at, all) => all.slice(at).match(/^'\.\/\w+\.wasm'/) ? "'../" : m)
        // Filled in here, not with `define`: that would add a file of hashes to elements without a module.
        .replace(/(?<!const )\bHASHES\b/, () => JSON.stringify(hashes)) }));
      b.onLoad({ filter: /src\/.*\.ts$/ }, ({ path }) => ({ loader: 'ts', contents: shortCss(readFileSync(path, 'utf8')) }));
    } }],
  });
  rmSync(join(dist, 'types'), { recursive: true, force: true });
  execFileSync(join(root, 'node_modules/.bin/tsc'), ['--noEmit', 'false', '--emitDeclarationOnly', '--declaration', '--rewriteRelativeImportExtensions', '--rootDir', 'src', '--outDir', 'dist/types'], { cwd: root, stdio: 'inherit' });
  if (existsSync(join(root, 'src/a2ui/catalog.json'))) cpSync(join(root, 'src/a2ui/catalog.json'), join(dist, 'a2ui/catalog.json'));
}

// Builds what the comparison needs into bench/out, and reports each setup's download size.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { root } from '../scripts/blood.mjs';
import { sizes } from '../scripts/size.mjs';

const out = join(root, 'bench/out');
export const names = ['blood', 'streamdown', 'plain', 'react-markdown'];

export async function buildSetups() {
  mkdirSync(out, { recursive: true });
  await build({
    absWorkingDir: root, entryPoints: names.map((n) => `bench/setups/${n}.js`), outdir: out,
    bundle: true, minify: true, format: 'esm', target: 'es2022', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error',
  });
  writeFileSync(join(out, 'in.css'), '@import "tailwindcss" source(none);\n@source "../../node_modules/streamdown/dist/*.js";\n');
  execFileSync(process.execPath, [join(root, 'node_modules/@tailwindcss/cli/dist/index.mjs'), '-i', join(out, 'in.css'), '-o', join(out, 'streamdown.css'), '--minify'], { stdio: 'ignore' });
  const kb = (file) => brotliCompressSync(readFileSync(join(out, file))).length / 1024;
  const download = {
    blood: sizes().find((s) => s.entry === 'markdown').bytes / 1024,
    streamdown: kb('streamdown.js') + kb('streamdown.css'),
    plain: kb('plain.js'),
    'react-markdown': kb('react-markdown.js'),
  };
  for (const k in download) download[k] = +download[k].toFixed(1);
  writeFileSync(join(out, 'download.json'), JSON.stringify(download));
  return download;
}
if (process.argv[1]?.endsWith('bench/build.mjs')) console.log(await buildSetups());

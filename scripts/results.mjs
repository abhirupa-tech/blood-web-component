// Collects download sizes and Playwright's JSON reports into results/, for the Storybook results page.
//   node scripts/results.mjs report-chromium.json report-firefox.json …
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './blood.mjs';
import { sizes } from './size.mjs';

const out = (name, data) => writeFileSync(join(root, 'results', `${name}.json`), `${JSON.stringify(data, null, 1)}\n`);
mkdirSync(join(root, 'results'), { recursive: true });
out('sizes', sizes().map(({ entry, bytes, limit }) => ({ entry, kb: +(bytes / 1024).toFixed(1), limit: limit / 1024 })));

const reports = process.argv.slice(2);
if (reports.length) {
  const tests = new Map(), browsers = new Set();
  const walk = (suite, group) => {
    for (const s of suite.suites ?? []) walk(s, group);
    for (const spec of suite.specs ?? []) {
      const title = suite.title && !suite.title.endsWith('.ts') ? `${suite.title}: ${spec.title}` : spec.title;
      const key = `${group} ${title}`;
      if (!tests.has(key)) tests.set(key, { group, title, results: {} });
      for (const t of spec.tests) { browsers.add(t.projectName); tests.get(key).results[t.projectName] = t.status === 'skipped' ? 'skipped' : t.status === 'unexpected' ? 'failed' : 'passed'; }
    }
  };
  for (const file of reports) for (const suite of JSON.parse(readFileSync(file, 'utf8')).suites) walk(suite, suite.title.replace('.spec.ts', ''));
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  out('tests', { date: new Date().toISOString().slice(0, 10), commit, browsers: [...browsers], tests: [...tests.values()] });
}

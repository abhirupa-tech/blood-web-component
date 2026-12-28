import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { EventSchemas } from '@ag-ui/core/schemas';
import { createAgUiAdapter, type AgUiEvent } from '../src/ag-ui.ts';
import { expect, test } from './helpers.ts';

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

/** Runs events through the adapter with stand-in elements, after checking them against AG-UI's own schema. */
function replay(events: AgUiEvent[]) {
  const log: string[] = [];
  const text = (kind: string) => ({ id, role, subagentRunId }: { id: string; role?: string; subagentRunId?: string }) => {
    log.push(`${kind} ${id}${role ? ` ${role}` : ''}${subagentRunId ? ` by ${subagentRunId}` : ''}`);
    return { append: (s: string) => { log.push(`${id}+${s}`); }, finish: () => { log.push(`${id}.`); }, set incomplete(v: boolean) { log.push(`${id} incomplete ${v}`); } };
  };
  const adapter = createAgUiAdapter({
    message: text('message'),
    reasoning: text('reasoning'),
    toolCall: ({ id }) => new Proxy({ appendArgs: (s: string) => { log.push(`${id}+${s}`); } } as any, { set: (o, k, v) => { o[k] = v; log.push(`${id} ${String(k)}=${v}`); return true; } }),
    request: () => ({ set toolCalls(v: unknown) { log.push(`calls ${JSON.stringify(v)}`); }, set requests(v: any) { log.push(`requests ${v.map((r: any) => r.id)}`); } } as any),
  });
  for (const e of events) { EventSchemas.parse(e); adapter.handle(e); }
  return log;
}
const run = { threadId: 't', runId: 'r' };

test('messages, interleaved and in chunks', () => {
  expect(replay([
    { type: 'RUN_STARTED', ...run },
    { type: 'TEXT_MESSAGE_START', messageId: 'a', role: 'assistant' },
    { type: 'TEXT_MESSAGE_START', messageId: 'b', role: 'user' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: '1' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'b', delta: '2' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: '3' },
    { type: 'TEXT_MESSAGE_END', messageId: 'a' },
    { type: 'TEXT_MESSAGE_END', messageId: 'b' },
    { type: 'TEXT_MESSAGE_CHUNK', messageId: 'c', role: 'assistant', delta: '4' },
    { type: 'TEXT_MESSAGE_CHUNK', delta: '5' },
    { type: 'TEXT_MESSAGE_CHUNK', messageId: 'd', delta: '6' },
    { type: 'RUN_FINISHED', ...run },
  ])).toEqual(['message a assistant', 'message b user', 'a+1', 'b+2', 'a+3', 'a.', 'b.', 'message c assistant', 'c+4', 'c+5', 'c.', 'message d assistant', 'd+6', 'd.']);
});

test('reasoning is shown and encrypted reasoning is not', () => {
  expect(replay([
    { type: 'REASONING_START', messageId: 'r' },
    { type: 'REASONING_MESSAGE_START', messageId: 'r', role: 'reasoning' },
    { type: 'REASONING_MESSAGE_CONTENT', messageId: 'r', delta: 'hm' },
    { type: 'REASONING_MESSAGE_END', messageId: 'r' },
    { type: 'REASONING_ENCRYPTED_VALUE', subtype: 'message', entityId: 'r', encryptedValue: 'SECRET' },
    { type: 'REASONING_END', messageId: 'r' },
  ])).toEqual(['reasoning r reasoning', 'r+hm', 'r.']);
});

test('a tool call pauses for approval, then finishes in the next run', () => {
  expect(replay([
    { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'mail' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"a":' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '1}' },
    { type: 'TOOL_CALL_END', toolCallId: 't1' },
    { type: 'RUN_FINISHED', ...run, outcome: { type: 'interrupt', interrupts: [{ id: 'i', reason: 'tool_call', toolCallId: 't1' }, { id: 'j', reason: 'tool_call', toolCallId: 'unknown' }] } },
    { type: 'RUN_STARTED', threadId: 't', runId: 'r2' },
    { type: 'TOOL_CALL_RESULT', messageId: 'm', toolCallId: 't1', content: 'sent' },
    { type: 'RUN_FINISHED', threadId: 't', runId: 'r2', outcome: { type: 'success' } },
  ])).toEqual(['t1 name=mail', 't1 status=running', 't1+{"a":', 't1+1}', 't1 args={"a":1}', 't1 status=waiting', 'calls [{"id":"t1","name":"mail","args":"{\\"a\\":1}"}]', 'requests i,j', 't1 result=sent', 't1 status=done']);
});

test('an error marks what was unfinished', () => {
  expect(replay([
    { type: 'TEXT_MESSAGE_CHUNK', messageId: 'a', role: 'assistant', delta: 'half' },
    { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'x', subagentRunId: 's' },
    { type: 'STATE_SNAPSHOT', snapshot: { a: 1 } },
    { type: 'RUN_ERROR', message: 'lost' },
  ])).toEqual(['message a assistant', 'a+half', 't1 name=x', 't1 status=running', 'a.', 'a incomplete true', 't1 status=failed']);
});

test('the A2UI catalog is valid and leaves the app its decisions', async () => {
  const Ajv = createRequire(import.meta.url)('ajv/dist/2020').default;
  const ajv = new Ajv({ strict: false, validateFormats: false });
  const catalog = json('../src/a2ui/catalog.json');
  ajv.addSchema(json('fixtures/common_types.json'));
  const valid = ajv.compile(json('fixtures/catalog_definition.json'));
  expect(valid(catalog), JSON.stringify(valid.errors)).toBe(true);
  expect(Object.keys(catalog.components)).toEqual(['AgentryMarkdown', 'AgentryDiff', 'AgentryTable']);
  expect(JSON.stringify(catalog.components)).not.toMatch(/policy|sources|"src"|limit|request/i);
});

test('an agent can use the catalog through A2UI’s Lit renderer, but not set policy', async ({ browser }) => {
  const out = await build({ entryPoints: ['test/a2ui-lit.ts'], bundle: true, write: false, format: 'esm', target: 'es2022', define: { HASHES: JSON.stringify({ md: '', diff: '' }) }, external: [] });
  const page = await browser.newPage();
  // Lit creates its own Trusted Types policy, which the strict test page forbids.
  await page.route('**/test/page.html', (r) => r.fulfill({ body: '<!doctype html><title>A2UI</title>', contentType: 'text/html' }));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The bundle looks for the modules beside the page.
  await page.route('**/test/*.wasm', (r) => r.fulfill({ path: `dist/${new URL(r.request().url()).pathname.split('/').pop()}`, contentType: 'application/wasm' }));
  await page.route('**/test/bundle.js', (r) => r.fulfill({ body: out.outputFiles[0]!.text, contentType: 'text/javascript' }));
  await page.goto('/test/page.html');
  await page.evaluate(() => import('/test/bundle.js' as string));
  const catalogId = json('../src/a2ui/catalog.json').catalogId;
  await page.evaluate((catalogId) => (globalThis as any).send([
    { version: '1.0', createSurface: { surfaceId: 's', catalogId, dataModel: { reply: '**Hello** ![x](https://evil.example/x.png)' } } },
    { version: '1.0', updateComponents: { surfaceId: 's', components: [{ id: 'root', component: 'AgentryMarkdown', value: { '@path': '/reply' } }] } },
  ]), catalogId);
  await expect(page.locator('agentry-markdown strong')).toHaveText('Hello');
  await expect(page.locator('agentry-markdown img')).toHaveCount(0);
  await page.evaluate(() => (globalThis as any).send([{ version: '1.0', updateDataModel: { surfaceId: 's', path: '/reply', value: '**Bye**' } }]));
  await expect(page.locator('agentry-markdown strong')).toHaveText('Bye');
  expect(errors).toEqual([]);
  await page.close();
});

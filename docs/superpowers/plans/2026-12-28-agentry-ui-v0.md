# agentry-ui v0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship v0 (Milestones 0 and 1 of the spec): all eight components, the AG-UI adapter, the A2UI catalog, a repeatable benchmark and a public Storybook.

**Architecture:** Blood parses and compares, and returns numbered instructions. One small TypeScript page builder executes them against a fixed table of safe elements. Elements that compute little (`sources`, `reasoning`, `json`, `tool-call`, `request`) are plain TypeScript and reuse that builder through `<agentry-markdown>` and `<agentry-diff>`.

**Tech Stack:** Blood 0.0.25 → `wasm32-unknown-unknown`; TypeScript; esbuild; Playwright; Storybook 11 (Web Components, Vite).

**Spec:** https://claude.ai/artifact/3uiZJ5pk9V9X8X9d1HZ3kE

## Global Constraints

- No runtime dependencies. Blood 0.0.25, pinned by SHA-256. Compiled modules stay out of Git.
- Size, brotli: shell plus one element ≤ 8 KB; Markdown module ≤ 105 KB (aim 70); diff module ≤ 60 KB.
- Speed: ≤ 8 ms per streaming update at 100 KB; 30 updates a second at 4× CPU throttling.
- Shell (`src/shell/`) ≤ 1,500 lines. The Blood module is untrusted: the shell re-checks every instruction.
- Never `innerHTML`, inline styles or inline handlers. Only `'wasm-unsafe-eval'` is needed in a strict CSP.
- Remote images blocked by default; links `http`, `https`, `mailto` only, on click. Only host code sets policy.
- Limits: Markdown 2 MB → plain text; output 16 MB or 64× source → stop with a notice; nesting 32 → flattened; diff 2 MB or 50,000 lines → message; table 64 MB → refused.
- WCAG 2.2 AA. Chromium, Firefox and WebKit.

## Instruction format

Blood returns `u32` words, then UTF-8 text:

| Part | Content |
|---|---|
| Header, 5 words | status, path length, instruction count, text bytes, reserved |
| Path | child indexes from the root to the node where building resumes |
| Instructions, 2 words each | `op \| tag << 8 \| aux << 16`, then the UTF-16 length of text it consumes |
| Text | one string, consumed in order |

`op`: 1 open, 2 close, 3 text, 4 append to the text node at the path, 5 void element. `open`'s text is its one payload (address, language, list start). Link and image payloads are `address NUL title`. Text never contains NUL otherwise. Every instruction creates exactly one node, so Blood's child indexes match the page.

A session keeps the previous result. It returns only what follows the first difference, so a streaming update costs what changed, not the whole document. Links, images and citations in the last block stay inactive until the block is complete.

## Files

| Path | Responsibility |
|---|---|
| `core/wire/` | Shared instruction writer: coalescing, UTF-16 lengths, nesting limit, first difference |
| `core/mdw/`, `core/diffw/`, `core/tablew/` | One package per module; exports `wc_*` |
| `scripts/blood.mjs`, `scripts/build.mjs` | Fetch the pinned toolchain; build modules, JS, types, size report |
| `src/shell/` | `loader.ts`, `memory.ts`, `builder.ts`, `policy.ts`, `element.ts` |
| `src/{markdown,sources,diff,reasoning,json,tool-call,request,table}.ts` | One element each |
| `src/ag-ui.ts`, `src/a2ui/` | Adapters |
| `test/`, `bench/`, `stories/`, `.storybook/`, `.github/workflows/` | Checks, measurements, public pages, CI |

## Review Focus

1. An emoji split across two `append()` calls → shown whole.
2. `append()` before the module has loaded, or while the element is not on the page → no text lost.
3. JSON numbers beyond 2^53, repeated keys, or integer-like keys in a tool's inputs → shown exactly as sent.
4. The user selects text while a reply streams → the selection survives.
5. A second `requests` value arrives after an answer, or the answer is clicked twice → one response per set.

Each has a named test in the owning task.

---

### Task 1: Instruction writer, Markdown module and page builder (Milestone 0)

**Produces:** `wc_md_open() -> u64`, `wc_md_append(h, chunk, mut out) -> i64` (bytes needed; negative = error), `wc_md_read(h, mut out) -> i64`, `wc_md_free(h)`. `loadModule(name): Promise<Module>`; `Builder(root, hooks).apply(patch, live)`; `patch = { path, ops, text }`.

- [x] Blood tests in `core/wire`: coalesced text, UTF-16 lengths for `é` and `😀`, 40 nested quotes → 32, path of the first difference, append detection
- [x] Blood tests in `core/mdw`: each block and inline kind; any split of a document gives the same page model
- [x] Browser tests: `builder.spec.ts` (every tag; random instructions create only listed elements or throw), `streaming.spec.ts` (random splits equal one pass)
- [x] `bench/route.mjs`: instructions against HTML template, 100 KB and long conversation. **Gate:** ≤ 8 ms per update on one route
- [x] Commit

### Task 2: `<agentry-markdown>`, address policy and limits

**Produces:** `AgentryMarkdown { value; append(s); finish(); reset(); urlPolicy: { images?: string[]; links?: string[] }; sources; incomplete }`; events `agentry-link { href, host }` (cancellable), `agentry-blocked { kind, host }`. `checkUrl(kind, raw, policy): { ok, href, host }`.

- [x] `policy.spec.ts`: `javascript:`, `data:`, `java\nscript:`, protocol-relative, credentials in the address, internationalised hosts, exact host match (`example.com.evil.test` refused)
- [x] `markdown.spec.ts`: Review Focus 1, 2 and 4; 2 MB limit; output limit; module failure shows source; retry
- [x] `spec.spec.ts`: CommonMark 0.31.2 and GFM examples, raw HTML as text; the known-difference list is in the file, with a reason each
- [x] `security.spec.ts`: attack corpus under a strict CSP and Trusted Types with zero requests, scripts or navigations
- [x] Commit

### Task 3: `<agentry-sources>` and citations

**Produces:** `type Source = { id: string; title: string; url: string }`; `AgentrySources { sources; urlPolicy }`; event `agentry-cite { id }`.

- [x] `sources.spec.ts`: `[1]` with a source is a button; without one, or inside code or a link, it is text; a `javascript:` source is not a link
- [x] Commit

### Task 4: `<agentry-diff>`

**Produces:** `wc_diff(before, after, context, split, mut out) -> i64`; `AgentryDiff { oldText; newText; mode; context; stats }`; event `agentry-diff-ready { added, deleted }`.

- [x] Blood tests: hunks, line numbers, word marks, missing final newline, CRLF, badges for zero-width, bidirectional and tag characters
- [x] `diff.spec.ts`: rebuilding both files from the page equals the inputs with full context; limits; two unrelated 10,000-line files never block a frame for more than 100 ms
- [x] Commit

### Task 5: `<agentry-reasoning>` and `<agentry-json>`

**Produces:** `AgentryReasoning { append; finish; status: 'thinking' | 'done' }`; `AgentryJson { value: string | object; error }`.

- [x] `json.spec.ts`: Review Focus 3; invalid JSON is text; addresses are not links; 5 MB opens without a 100 ms block; depth and size notices
- [x] `bench/json.mjs` decides the engine; record the result
- [x] Commit

### Task 6: `<agentry-tool-call>` and `<agentry-request>`

**Produces:** `AgentryToolCall { name; status; appendArgs(s); args; result }`; `AgentryRequest { requests: Interrupt[]; toolCalls: { id, name, args }[] }`; event `agentry-response { resume: { interruptId, status, payload? }[] }`.

- [x] `request.spec.ts`: Review Focus 5; no default button; Enter never approves; hidden characters shown; expired requests locked; edits shown as a diff; unsupported schema needs the app's own form
- [x] Commit

### Task 7: AG-UI adapter and A2UI catalog

**Produces:** `createAgUiAdapter(hosts): { handle(event) }`, where `hosts` supplies elements for messages, reasoning, tool calls and requests; `src/a2ui/catalog.json`; bindings.

- [x] `ag-ui.spec.ts`: every row of the spec's event table; interleaved messages; `RUN_ERROR` marks incomplete; encrypted reasoning ignored
- [x] `a2ui.spec.ts`: catalog validates against the v1.0 schema; policy, limits, `src` and requests are absent
- [x] Commit

### Task 8: `<agentry-table>` (gated)

- [x] `bench/table.mjs`: load, filter and sort 100,000 rows, Blood against a well-written JavaScript version. **Gate:** Blood ≥ 2× faster end to end, otherwise the element uses TypeScript
- [x] `table.spec.ts`: quoting, sorting, filtering, full row count announced, keyboard, 64 MB limit
- [x] Commit

### Task 9: Benchmark, conditions, Storybook, CI and documentation

- [x] `bench/run.mjs`: Streamdown, plain JavaScript and `react-markdown` against `<agentry-markdown>`; 4 KB and 100 KB; 1×, 4× and 6× CPU; emulated phones; writes `results.json`
- [x] `conditions.spec.ts`: slow networks, a cut connection, an uneven stream
- [x] Storybook: a page per component, theming, security lab, agent playground, performance, test results; every story also runs through axe
- [x] CI: build, test, budgets; Pages on merge to `main`
- [x] `custom-elements.json`, `llms.txt`, a skill file, README
- [x] Commit

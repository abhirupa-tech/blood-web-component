# blood-wc: design spec

**Status:** draft for review. No product code exists yet.
**Date:** 2026-12-28
**Toolchain checked:** [Blood](https://github.com/anomalyco/blood) 0.0.25 (Anomaly's language), Chromium 159

Statements marked **[measured]** come from a throwaway probe built for this spec; the numbers and method are in [Appendix A](#appendix-a-measurements). Statements marked **[unproven]** are design bets that a milestone has to confirm.

---

## 1. Summary

`blood-wc` is a small library of web components for showing **content written by AI agents**: streamed Markdown, code diffs and data tables. Parsing and comparison run in WebAssembly compiled from Blood. A thin TypeScript layer builds the page elements and enforces the security rules.

The proposed positioning is **"the safe, fast renderer for agent output"**, not "a UI kit written in Blood". Three facts led there:

1. **Streaming Markdown is where Blood wins clearly.** Parsing 100 KB takes 0.9 ms, against 5.8 ms for `marked` and 24.3 ms for `marked` plus the DOMPurify sanitizer. **[measured]** A chat interface re-renders on every frame and has 16.7 ms to do it.
2. **Agent output is a live security problem.** In [EchoLeak](https://arxiv.org/html/2509.10540v1) (CVE-2025-32711), an injected prompt made Microsoft 365 Copilot emit a Markdown image whose URL carried private data out. The renderer was part of the attack.
3. **There is a gap to fill.** [A2UI](https://github.com/google/A2UI), the main standard for agent-built interfaces, says its basic `Text` component supports simple Markdown *without HTML, images or links*. A richer Markdown component with a strict link and image policy fits beside it.

### The questions behind this spec

| Question | Answer |
|---|---|
| Can the components be fast? | Yes for Markdown, by a wide margin. Yes for large diffs, if we pick the right algorithm. Not automatically for tables: simple filtering tied with plain JavaScript. **[measured]** |
| Can everything move into WebAssembly? | No, and it shouldn't. WebAssembly can't touch the page; every update passes through JavaScript. We put computation in Blood and page updates in TypeScript. |
| Is it smaller? | No. The Blood Markdown module is about 105 KB compressed, against 31 KB for `marked` + DOMPurify. The speed has to earn that. **[measured]** |
| Can we prevent prompt injection? | No renderer can. Injection happens in the model, before we see the text. We can stop injected output from **running code, leaking data through URLs or disguising links**. Section 7 is precise about this. |
| Are the components secure? | They are designed so that a wrong or compromised Blood module still can't inject script. Blood itself is pre-alpha and unaudited, so v0.x is not for production. |
| Can agents and AG-UI use it? | Yes. AG-UI carries events and A2UI describes the interface; we plug into both. Section 8. |

---

## 2. Goals, non-goals, anti-goals

### Goals

- **G1.** Three elements, `<blood-markdown>`, `<blood-diff>` and `<blood-table>`, usable from plain HTML or any framework, with zero runtime dependencies.
- **G2.** Stream a 100 KB Markdown document at 60 frames per second on a mid-range laptop.
- **G3.** Untrusted input can't execute script, make a network request, or navigate without a user action, under default settings.
- **G4.** An agent can drive the components through A2UI v1.0 and AG-UI 1.0 without custom glue in the host app.
- **G5.** A public demo and benchmark that report losses as well as wins. This is the source for the Medium article.

### Non-goals for v0.x

- Buttons, inputs, dialogs, themes. A2UI's basic catalog and every design system already cover these.
- Our own agent protocol, or our own A2UI renderer.
- Syntax highlighting, math, Mermaid, Markdown footnotes.
- Editing, merging or approving diffs. The host supplies those buttons.
- Production support, until Blood reaches a stable release.

### Anti-goals: failure even if it works

- A benchmark that wins by leaving out the cost of crossing between JavaScript and WebAssembly.
- Any claim that the library "prevents prompt injection".
- WebAssembly used where plain JavaScript is as fast.

---

## 3. What we found

### 3.1 Blood already has most of the engines

The handover assumed we would write three engines. Blood's own repository ships two of them, MIT licensed, with no host access (`caps: []`):

| Need | Existing package | What we add |
|---|---|---|
| Markdown | `pkg/md`: CommonMark 0.31.2 and GitHub-flavoured, with a structured event API | Compact output, limits, block comparison |
| Diff | `pkg/diff`: line diffs, unified patches, a WebAssembly interface | Word-level highlighting, compact output |
| Table | `pkg/csv`, `std.sort`, `pkg/fuzzy`, `pkg/regex` | The row index and filter pipeline |

This cuts the work substantially. The engineering that remains is the interface between Blood and the page, the security model and the agent integration, which is also the more interesting story.

### 3.2 Measurements that shaped the design

All times are Chromium medians on one shared cloud machine and include copying strings in and out. Treat ratios as indicative, not publishable.

| Workload | Blood | JavaScript | Verdict |
|---|---:|---:|---|
| Markdown, 4 KB | 0.04 ms | 0.22 ms `marked`; 1.08 ms with DOMPurify | Win |
| Markdown, 100 KB | 0.9 ms | 5.8 ms; 24.3 ms with DOMPurify; 5.2 ms `markdown-it` | **Clear win** |
| Diff, 2,000 lines, 5% edited | 0.46 ms | 0.78 ms `diff` | Small win; both imperceptible |
| Diff, 10,000 lines, 20% edited, default mode | 60.9 ms | 4.7 ms | **Loss** |
| Same shape of input, `MINIMAL` mode (Node) | 1.7 ms | 11.2 ms | **Win** |
| Filter 100,000 rows by substring | 3.7–4.2 ms | 2.7–3.9 ms | **Tie or loss** |
| Copy those rows into WebAssembly | 145 ms, once | none | Cost |

| Compressed size (brotli) | Blood, optimised for size | JavaScript |
|---|---:|---:|
| Markdown | 104.7 KB | 31.3 KB (`marked` + DOMPurify) |
| Diff | 54.7 KB | 2.0 KB (`diff`) |

Other results that matter:

- **One citation stalls the built-in stream.** `pkg/md`'s streaming renderer released nothing until the end of a document that opened with `[citation]`, because a later line could define that link. Agents write citations constantly. Section 5.3 avoids this.
- **Small inputs can become huge.** 58 KB of repeated reference links produced 100 MB of HTML and 267 MB of memory. Limits are required (section 7.4).
- **Deep nesting was handled.** 100,000 nested quote markers, 100,000 open brackets and similar inputs finished in 20 ms or less without crashing.
- **Building works.** Modules compile in seconds with zero imports: they have no access to the page or network.
- **Strict security headers need one addition.** Under a Content Security Policy, compilation fails unless `script-src` includes `'wasm-unsafe-eval'`.

---

## 4. Approaches considered

**A. Focused agent-output renderer (recommended).** Three components, compute in Blood, page updates and policy in TypeScript, integration through A2UI and AG-UI.
*Trade-off:* a narrower promise than "a component library", but one the measurements support and few others make.

**B. General Blood component library.** Buttons, inputs, tabs and so on.
*Why not:* these do almost no computation, so WebAssembly only adds download size. It also competes with every mature design system.

**C. Everything in Blood, using Anomaly's [`blood-web`](https://github.com/anomalyco/blood-web) framework.** It renders whole interfaces from Blood.
*Why not:* it targets Blood apps rather than embeddable custom elements, it still ships about 10.5 KB of JavaScript, its counter example is 40 KB compressed, and its README warns it may be removed without notice. We borrow its idea of sending compact binary instructions to a small JavaScript patcher.

The rest of this document assumes A.

---

## 5. Architecture

```text
 host app or agent
      │ text, patches, rows
      ▼
┌──────────────── TypeScript shell (trusted) ────────────────┐
│ custom element → session → builder → shadow DOM            │
│                     │         ▲          ▲                 │
│                     │         │          └── URL policy    │
└─────────────────────┼─────────┼────────────────────────────┘
              bytes in│         │instructions out (bounded)
                      ▼         │
┌──────────── Blood module (untrusted, zero imports) ────────┐
│ parse · compare · index · emit instructions                │
└────────────────────────────────────────────────────────────┘
```

### 5.1 The key rule: Blood never produces HTML

The obvious design has Blood return an HTML string for `innerHTML`. We don't do that. Blood returns a list of numbered instructions such as "open element 7", "text, bytes 120–164", "close". TypeScript carries them out with `document.createElement` and `textContent`, looking up element 7 in a fixed table.

- **No HTML is ever parsed**, so there is no HTML to sanitize and no DOMPurify.
- **The table is the limit.** It has no `script`, `iframe`, `style`, `form` or event handlers. A buggy or compromised module can show wrong text; it can't name an element outside the table.
- **It works under strict Trusted Types** without a policy, because it never uses `innerHTML`.

**Cost [unproven]:** creating elements one by one may be slower than `innerHTML`, which took 4.4 ms for the 100 KB document. Milestone 0 measures it. Section 5.3 limits the work to blocks that changed.

**Fallback if it is too slow:** Blood returns HTML, TypeScript parses it in an inert `<template>`, checks every node against the same table, then inserts it. Same guarantees, one more pass.

### 5.2 Interface between TypeScript and Blood

One module per component, loaded only when that element is first used. Splitting costs about 34 KB more if a page uses both Markdown and diff, but most pages use one, and a crash in one can't affect the other.

Every module exports the same shape:

| Export | Purpose |
|---|---|
| `wc_abi_version() -> u32` | The shell refuses a mismatch |
| `wc_open(options) -> u64` | Create a session; 0 means failure |
| `wc_<verb>(handle, bytes, …) -> i64` | Do work; negative values are error codes |
| `wc_output(handle, out) -> i64` | Bytes needed; copies them when they fit |
| `wc_close(handle)` | Free the session |

Instruction format, little-endian: a 16-byte header (version, block count, first changed block, flags), then records of `opcode: u8`, `tag: u8`, `flags: u16`, `offset: u32`, `length: u32`. Offsets point into a text area in the same buffer. The shell checks every offset, length, tag and nesting depth before using it.

Rules for the shell:

- Re-create memory views after every call, because memory can grow and invalidate old ones.
- Convert `u32` values with `>>> 0`; 64-bit values arrive as `BigInt`.
- If a text chunk ends in half of a surrogate pair (a split emoji), hold that half until the next chunk. Otherwise the encoder replaces it with `�`.
- After a trap, discard the instance and rebuild from the source text. In the probe an instance kept answering after a trap, but its state can't be trusted.
- WebAssembly memory never shrinks. Replace an instance once it exceeds 64 MB and its sessions can be rebuilt.

### 5.3 Streaming

Agents stream a few characters at a time. The design is **re-parse everything once per frame, then update only what changed**:

1. `append(chunk)` adds to a buffer. Work happens at most once per animation frame, however many chunks arrive.
2. Blood re-parses the whole document and compares its top-level blocks with the previous frame's.
3. It returns the index of the first changed block, plus instructions from there on.
4. TypeScript removes the blocks from that index and appends the new ones. Earlier blocks, and any text selected in them, stay untouched.

This handles half-written blocks and late link definitions with one mechanism, and avoids the citation stall. It is affordable only because a full parse is so fast. Above 1 MB of source, the update rate drops to keep parsing under a quarter of each frame.

### 5.4 Loading

- `WebAssembly.instantiateStreaming` with a URL resolved from `import.meta.url`; falls back to a buffer if the server sends the wrong content type. An override sets a custom URL.
- The build writes each module's SHA-384 hash into the TypeScript, passed as `fetch`'s `integrity`. A swapped module won't load.
- Until the module is ready, the element shows its source as plain text. If loading fails, it stays that way and fires `blood-error`. Content is never blank.

### 5.5 Repository layout

```text
core/                      Blood workspace, toolchain pinned to 0.0.25
  ops/                     instruction writer, limits
  markdown/  diff/  table/ one package per module
src/
  shell/                   loader, session, builder, URL policy, base element
  markdown.ts  diff.ts  table.ts
  a2ui/                    catalog.json, optional Lit bindings
  ag-ui.ts                 optional event adapter
  index.ts                 registers all; each element also has its own entry
demo/                      static page and benchmark
test/                      unit, browser, conformance, hostile inputs
```

This replaces the single-file `core/*.blood` layout in the handover, because Blood exports are declared per package.

---

## 6. Components

Shared behaviour:

- Properties carry data; attributes mirror only simple settings.
- Shadow DOM, styled through `--blood-*` custom properties and `::part()`. Follows light and dark mode. Styles use `adoptedStyleSheets`, so no inline-style exception is needed in the host's security headers.
- `contain: content`, so agent content can't draw outside its own box.
- Events bubble and cross the shadow boundary. Any payload taken from content is documented as untrusted.

### 6.1 `<blood-markdown>`

```html
<blood-markdown id="reply"></blood-markdown>
<script type="module">
  import 'blood-wc/markdown';
  for await (const token of agentStream) reply.append(token);
  reply.finish();
</script>
```

| Member | Meaning |
|---|---|
| `value: string` | Replace the whole document |
| `append(chunk)`, `finish()`, `reset()` | Streaming |
| `urlPolicy` | Section 7.3; the default blocks all remote images |
| event `blood-link` | Fires before navigation; cancelable |
| event `blood-blocked` | A URL was refused; carries the context and host only |

Dialect: GitHub-flavoured Markdown. Raw HTML always shows as text, with no option to change that. Links inside the still-changing last block stay inactive until the block is complete, because a half-streamed address can point somewhere else.

### 6.2 `<blood-diff>`

| Member | Meaning |
|---|---|
| `before`, `after: string` | The two texts |
| `mode` | `unified` (default) or `split` |
| `context` | Unchanged lines around each change; default 3 |
| `stats` | Lines added and removed |
| event `blood-diff-ready` | Carries `stats` |

- Uses `MINIMAL` mode, which won clearly in the probe. Its documentation warns of quadratic worst cases, so Milestone 2 measures two unrelated 10,000-line files. If a safe input ends up blocking for more than 50 ms, diffs move to a Web Worker.
- Word-level highlighting inside changed lines runs the same algorithm over words.
- **Hidden characters are always shown.** Text-direction overrides, zero-width characters and other invisible controls appear as visible badges with a warning count. Someone approving an agent's code change must see [what will really run](https://trojansource.codes/).
- Accepting a unified patch as input is planned for v0.2.

Diff has the weakest size case: 55 KB against 2 KB. It stays because reviewing agent edits is central to the use case, large inputs benefit, and the character check is useful. The demo will say this openly.

### 6.3 `<blood-table>`: conditional

Copying JavaScript rows into WebAssembly costs more than it saves. The version worth building **never creates JavaScript strings for rows nobody sees**:

- `src` or `loadCsv(bytes)` passes raw bytes straight into Blood.
- Blood indexes, filters and sorts, then returns row numbers.
- TypeScript decodes only the 30 or so visible rows.

| Member | Meaning |
|---|---|
| `src`, `loadCsv(bytes)` | CSV input |
| `columns` | Labels, types, alignment |
| `filter`, `sort` | Current view |
| event `blood-row-select` | Row number only |

**Ship gate [unproven]:** loading, filtering and sorting 100,000 rows must be at least **2× faster end to end** than a well-written JavaScript version. If not, `<blood-table>` ships with a TypeScript core or is dropped, and the article reports why.

`src` is a network request, so it goes through the URL policy and can't be set by an agent.

### 6.4 Accessibility (WCAG 2.2 AA)

- Markdown uses real headings, lists and tables. The host sets the starting heading level.
- While streaming, the region is `aria-busy`; completed text is announced politely once, not token by token.
- Diffs mark additions and removals with text and symbols, never colour alone.
- Tables follow the ARIA grid pattern with `aria-rowcount`, so virtual rows are announced correctly.
- Everything works by keyboard and respects reduced motion.

---

## 7. Security

### 7.1 What this can and can't do about prompt injection

Prompt injection means text the model reads changes what the model does. A renderer sees only the result, so it **can't detect or prevent it**. What it can do is limit the damage:

| Injected output tries to… | Our control | Left over |
|---|---|---|
| Run script | No HTML parsing; fixed element table | Browser bugs |
| Leak data by loading an image | Remote images blocked by default | Hosts the app allows |
| Leak data through a link | Click required; real destination shown; optional allowlist | A user who clicks anyway |
| Disguise a link | Host shown when link text looks like a different address | Convincing prose |
| Imitate the app's own interface | Contained box, no forms or styles | Text that lies |
| Hide characters from a reviewer | Made visible in diffs and code | Look-alike letters |
| Freeze the page | Size, output and depth limits | Slow devices |
| Trigger an action | Components never call tools or act on their own | The host's own handlers |

The text itself can still be false or manipulative. The README must say so.

### 7.2 Trust boundaries

1. **Content is hostile**, whoever wrote it.
2. **The Blood module is not trusted either.** Blood's security policy says its ownership checker "still accepts some unsafe programs". The module has zero imports, sits in WebAssembly's sandbox, and its output is validated.
3. **The TypeScript shell is trusted**, so it stays small enough to read in one sitting: a 1,500-line limit, enforced in CI.
4. **The host app is trusted.** Policy is set in JavaScript properties only, never in content, attributes or agent messages.

### 7.3 URL policy

Every address passes one function before it reaches an element. It runs in TypeScript, not Blood, so that the parser making the decision is the browser's own.

Rules follow A2UI's [draft URL security policy](https://github.com/google/A2UI/blob/main/specification/proposals/url_security_policy.md) so that hosts configure one model, with a stricter default:

| Context | A2UI default | blood-wc default |
|---|---|---|
| Images (`media`) | Any web host | **Blocked**; shows alt text and host |
| Links (`navigation`) | Web, `mailto:`, `tel:` | Web and `mailto:`, on click |
| Embeds (`embed`) | Any web host | Not supported |

```ts
el.urlPolicy = { media: ['cdn.example.com'], navigation: 'any' };
```

Links open with `noopener noreferrer`. The A2UI conformance file for this policy becomes part of our test suite; its licence is Apache 2.0.

### 7.4 Limits

| Limit | Default | When exceeded |
|---|---|---|
| Markdown source | 2 MB | Plain text, with a notice |
| Instruction output | 16 MB or 64× the source, whichever is smaller (at least 64 KB) | Stop and show a notice |
| Nesting shown | 32 levels | Flatten |
| Diff input | 2 MB or 50,000 lines in total | Message, no diff |
| Table | 64 MB | Refuse |

Limits are checked inside Blood while output is produced, and again in TypeScript.

### 7.5 Supply chain

Pinned Blood version and lock file; hash-pinned modules; npm releases with provenance from CI; no install scripts. Two CI builds must produce identical modules.

### 7.6 Recommended host settings

```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self'; connect-src 'self'; require-trusted-types-for 'script'
```

A restrictive `img-src` blocks image leaks even if our code is wrong. Use both.

---

## 8. Agent integration

These names are easy to confuse. **AG-UI** is how agent events reach an app. **A2UI** is a format in which an agent describes an interface, chosen from a catalog the app allows. A2UI messages often travel over AG-UI. We need both.

### 8.1 A2UI: agents choose our components

We publish an A2UI v1.0 catalog. Any A2UI host can register it, and the model sees only this vocabulary:

```json
{
  "id": "review",
  "component": "BloodDiff",
  "before": { "@path": "/file/before" },
  "after": { "@path": "/file/after" },
  "mode": "split"
}
```

- Components: `BloodMarkdown`, `BloodDiff`, and `BloodTable` if it ships.
- Agents can set content and layout. They **can't** set URL policy, limits or a table's `src`; these are absent from the catalog, so schema validation rejects them.
- Descriptions are written for models and say when *not* to use each component.
- Optional bindings for A2UI's Lit renderer live in `blood-wc/a2ui-lit`, with Lit as a peer dependency. The core stays dependency-free.

### 8.2 AG-UI: streaming text

`blood-wc/ag-ui` is a small adapter without dependencies. It handles only text events:

| AG-UI event | Action |
|---|---|
| `TEXT_MESSAGE_START` | Host callback supplies an element |
| `TEXT_MESSAGE_CONTENT` | `append(delta)` |
| `TEXT_MESSAGE_END` | `finish()` |
| `TEXT_MESSAGE_CHUNK` | Start or append |
| `RUN_ERROR` | `finish()`, marked incomplete |

It ignores tool calls, state and raw events. AG-UI's specification requires those to be treated as untrusted, and acting on them is the host's decision.

**Approving a change** combines existing parts: AG-UI pauses with an interrupt, `<blood-diff>` shows the change, the host's own buttons collect the answer, and the host resumes the run. The component never reports approval.

### 8.3 Helping coding agents use the library

- `custom-elements.json`, the standard machine-readable description of the elements.
- `llms.txt` and one skill file with correct, tested examples.
- Error messages that state the fix.

**Deferred: WebMCP**, which lets a page offer tools to a browser agent. It is still a draft in a Chrome origin trial, and [its API has already moved](https://mcpplaygroundonline.com/blog/what-is-webmcp).

---

## 9. Budgets

CI fails a change that breaks these. Milestone 0 confirms or corrects them.

| Budget | Target |
|---|---|
| TypeScript shell plus one element | ≤ 8 KB brotli |
| Markdown module | ≤ 105 KB brotli, aiming for 70 |
| Diff module | ≤ 60 KB brotli |
| 100 KB Markdown, streaming update | ≤ 8 ms per frame, parse and page update |
| Module start after download | ≤ 10 ms |
| Runtime dependencies | 0 |

**When it pays off.** The Markdown module costs about 73 KB more than `marked` + DOMPurify, roughly 60 ms on a 10 Mbps connection. For one short static document, JavaScript is the better choice. It pays off for streaming, long or repeated content. The README should say so.

---

## 10. Testing

- **Blood:** unit tests plus Blood's built-in property tests (for example, applying a diff to `before` always gives `after`).
- **Correctness:** CommonMark and GitHub-flavoured spec examples through the full pipeline, except raw HTML cases, which must show as text.
- **Streaming:** splitting a document at any position must give the same final page as rendering it whole.
- **Hostile input:** known XSS strings, the reference-link expansion, invisible characters, A2UI's URL cases, and random instruction buffers sent straight to the TypeScript builder to simulate a compromised module.
- **No network:** in a real browser, hostile documents must cause zero requests.
- **Browsers:** Chromium, Firefox and WebKit, plus automated accessibility checks.
- **Benchmarks:** always include boundary and page-update costs, compare against current JavaScript libraries batched per frame in the same way, and publish raw results.

---

## 11. Risks

| Risk | Evidence | Response |
|---|---|---|
| Blood changes under us | Version 0.0.25; the Markdown writer API on the main branch already differs from the release | Pin the version, keep our Blood code thin, upgrade deliberately |
| Memory-safety gaps | Stated in Blood's security policy | Sections 5.1 and 7.2 assume them |
| Building elements is slower than `innerHTML` | Not measured | Milestone 0, with a fallback |
| Size puts people off | 3.3× larger for Markdown | Load on demand; use `EventStream` to drop unused renderers; be candid |
| Speed is not visible on small content | 1 ms or less either way at 4 KB | Lead with streaming, long content and safety |
| A2UI's URL policy changes | It is a draft | Keep it behind one function |

---

## 12. Milestones

Each one ends with something to show and a decision.

| | Deliverable | Continue if |
|---|---|---|
| **M0: proof** | Markdown through instructions to the page, compared with `innerHTML`; module size using `EventStream` only | Streaming budget met, by either route |
| **M1: `<blood-markdown>`** | Streaming, URL policy, limits, hostile-input tests, AG-UI adapter, demo page | Zero requests and zero script from hostile inputs |
| **M2: `<blood-diff>`** | Diff, word highlighting, hidden characters, A2UI catalog | Worst case handled without freezing |
| **M3: `<blood-table>`** | CSV prototype against a strong JavaScript version | At least 2× faster; otherwise change or drop |
| **M4: launch** | npm release, docs, public benchmark, article | |

M1 is worth publishing alone. If time runs short, a polished M1 beats three half-finished components. The strongest article angle is candid: *what moving agent rendering to WebAssembly made better, and where JavaScript won.*

---

## 13. Decisions

### Needed from you

1. **Focus.** Approve approach A, the agent-output renderer, over a general component library?
2. **Licence.** The repository is GPL-3.0. That deters many companies from embedding a front-end library, which works against adoption. **Recommendation:** MIT, matching Blood. It is easiest to change now, while the history is a single commit.
3. **Table.** Keep it as a gated experiment (recommended), or remove it from scope?

### Made here; object to any

- "Blood" means Anomaly's language, not the unrelated `jkindrix/blood`. The Wasm targets and the `.blood/` folder in the handover match it.
- Blood returns instructions, never HTML.
- Remote images are blocked by default.
- One module per component.
- Package name `blood-wc`. It was unregistered on npm when checked.
- Existing Blood packages instead of new engines.
- Component order: Markdown, diff, table.

### Left to the implementer

Exact opcodes and tags, colours and spacing, test runner and bundler, internal file splits.

---

## Appendix A: measurements

Taken 2026-12-28 on a 4-core Intel Xeon at 2.1 GHz, shared cloud machine. Synthetic documents and rows. One run each, reporting the median of repeated calls.

**Method.** A Blood package wrapped `pkg/md`, `pkg/diff` and a simple filter, built with:

```sh
blood build all --emit cdylib --target wasm32-unknown-unknown --opt z -o all.wasm
```

No `wasm-opt`. JavaScript comparisons: `diff` 10.0.1, `marked` 18.4.4, `markdown-it` 15.2.2, `dompurify` 3.5.2, bundled and minified with esbuild. Times are from Chromium 159 unless marked Node.

| Module | Raw | gzip | brotli |
|---|---:|---:|---:|
| Markdown, `--opt z` | 309,706 | 126,532 | 104,695 |
| Markdown, `--opt 3` | 628,462 | 211,304 | 156,192 |
| Diff, `--opt z` | 154,359 | 64,699 | 54,669 |
| Filter only, `--opt z` | 4,311 | 2,064 | 1,905 |
| All three, `--opt z` | 366,381 | 151,922 | 125,026 |

`--opt 3` was no faster in most tests and much larger, so we use `--opt z`.

| Diff of 10,000 lines, 20% edited (Node) | Time | Marked exact |
|---|---:|---|
| Blood, default | 30.1 ms | no |
| Blood, `MINIMAL` | 1.7 ms | yes |
| `diff` | 11.2 ms | |

Chromium gave 60.9 ms for Blood's default mode and 4.7 ms for `diff` on a separately generated input of the same shape. `MINIMAL` was measured only in Node.

**Streaming, 16.7 KB in 4,175 chunks, no per-frame batching:** Blood's incremental stream 3.2 ms in total, Blood re-parsing every chunk 395 ms, `marked` re-parsing every chunk 1,860 ms. Real apps batch per frame, so the 100 KB single-parse figures are the fairer comparison.

**Default `pkg/md` output on hostile input:** raw HTML was escaped, and `javascript:` and `data:` links were dropped. Remote images, links to any host and text-direction characters passed through. Section 7 covers those three.

**Limits of this data.** One machine, one browser, synthetic content, simple JavaScript baselines. The filter used no SIMD. Milestone 0 replaces these numbers with a reproducible harness.

## Appendix B: what we borrowed

| Source | Idea |
|---|---|
| [A2UI](https://github.com/google/A2UI) | Interfaces as data from an approved catalog; URL policy and its test cases |
| [AG-UI](https://github.com/ag-ui-protocol/ag-ui) | Text event lifecycle; interrupts for human approval; model output as untrusted input |
| [blood-web](https://github.com/anomalyco/blood-web) | Binary instructions to a small patcher; zero-import modules |
| [Blood's Wasm benchmarks](https://github.com/anomalyco/blood/tree/dev/bench/wasm) | Verify equal output before timing; publish the caveats |
| [Sanitizer API](https://blog.openreplay.com/html-sanitizer-api-overview/) | Considered for the HTML route; not in Safari yet, so not relied on |
| [EchoLeak](https://arxiv.org/html/2509.10540v1) | Block automatic image loading; treat reference-style links like any other |

# Benchmarks

All timings come from this repository's scripts in Chromium. Re-run them on your own machine: absolute
numbers differ between computers, ratios less so.

| Script | Question it answers |
| --- | --- |
| `route.mjs` | Is sending numbered instructions from Blood fast enough for streaming? |
| `run.mjs` | How does `<agentry-markdown>` compare with Streamdown, plain JavaScript and `react-markdown`? |
| `table.mjs` | Is Blood at least twice as fast as good JavaScript on 100,000 CSV rows? |

## How the comparison works

- **Show:** the median time from handing over the text to a laid-out page, after two warm-ups.
- **Streaming:** 50 KB in 200 steps, one per frame. 60 updates a second is the ceiling.
- **Busy:** how long the browser's main thread worked while streaming.
- **Long conversation:** the same, with 100 KB already on the page.

Every setup gets the same text, takes turns, and must display all of it. Streamdown runs its smallest
build (`streamdown/core`) with its copy and download buttons off, because the others draw none. Plain
JavaScript keeps finished blocks and replaces only what follows. Slower processors and phones are
emulated. Streamdown and `react-markdown` downloads include React. The latest results are in
[`results/bench.json`](../results/bench.json), including any missed target.

## Decisions made from measurements

**Table: Blood.** Load, sort and filter 100,000 rows (6.2 MB), identical results from both engines:
about 108 ms in Blood and 248 ms in JavaScript (2.3×). The rule was "at least 2×, otherwise TypeScript".

**JSON: TypeScript.** Finding the top-level entries of a 4.9 MB document takes 38 ms in TypeScript.
Scanning it in Blood takes 8 ms, before returning any positions, but adds about 11 KB to an element of
4 KB. Agent output is rarely that large, so the smaller download wins.

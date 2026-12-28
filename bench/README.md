# Benchmarks

All timings come from this repository's scripts in Chromium. Re-run them on your own machine: absolute
numbers differ between computers, ratios less so.

| Script | Question it answers |
| --- | --- |
| `route.mjs` | Is sending numbered instructions from Blood fast enough for streaming? |
| `table.mjs` | Is Blood at least twice as fast as good JavaScript on 100,000 CSV rows? |

## Decisions made from measurements

**Table: Blood.** Load, sort and filter 100,000 rows (6.2 MB), identical results from both engines:
about 108 ms in Blood and 248 ms in JavaScript (2.3×). The rule was "at least 2×, otherwise TypeScript".

**JSON: TypeScript.** Finding the top-level entries of a 4.9 MB document takes 38 ms in TypeScript.
Scanning it in Blood takes 8 ms, before returning any positions, but adds about 11 KB to an element of
4 KB. Agent output is rarely that large, so the smaller download wins.

# CPU profiles for ten Knotkit modules

The largest gap in this sample was a string-key lookup in the compressed trie. Reusing segmented keys cut a batch of
10,000 lookups from **10.67 ms to 7.19 ms** in the package benchmark. A native Map still took **0.093 ms** for exact
matches on the original strings. Recording each new snapshot-set value's first version directly saved **16%** on
construction. Follow-up measurements below cover deque and inverted-index traversal.

![Time per benchmark invocation relative to its reference across ten Knotkit modules](./relative-time.png)

## Where the time went

We chose ten distinct modules from the repository's Node benchmark gallery. The selection covers large historical gaps
in exact lookup, iteration and insertion, plus cases where the best choice depends on the layout, key domain or runtime.
This is a targeted sample. Each row uses its own operation count and baseline. The chart and table show the original
implementations. Times are microseconds per complete invocation on Bun 1.4.4, Apple M1 Pro, Darwin 23.4.0 arm64. Click a
module for the candidate and reference flame graphs.

| Module                                   | Timed workload                                                  | Knotkit (µs) |              Reference (µs) | What the profile supports                                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------- | -----------: | --------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [trie](./trie.svg)                       | 10,000 compressed-trie hits on 100,000 stored keys              |       11,942 |                 128.82, Map | The caller splits each input string. Traversal through child maps still dominates when segments are supplied. Use Map for exact lookup on intact strings.                                                |
| [inverted-index](./inverted-index.svg)   | Sum 256 packed posting IDs                                      |         1.57 |        0.26, array from Map | Most samples pass through generator resumption. Returning a native typed-array iterator directly changes early-exit behavior. The callback experiment below also lost.                                   |
| [deque](./deque.svg)                     | Checksum 100,000 elements of an array deque                     |       899.59 |               235.12, array | Resuming the generator dominates. A replacement must preserve mutation detection from iterator creation through the final step, and closing on early exit.                                               |
| [bitset](./bitset.svg)                   | Insert 100,000 scattered IDs and probe 1,000                    |       12,680 |                  3,890, Set | Sparse Roaring containers search sorted low IDs and shift their suffix on insertion. Changing the search loop slowed this workload.                                                                      |
| [frequency-table](./frequency-table.svg) | 512 Fenwick point reads over 4,096 buckets                      |         1.25 |           0.54, Uint32Array | JSC attributed the samples to the benchmark body after inlining. The measured budget is under 1 µs per batch above direct reads. The profile cannot apportion it between API checks and tree arithmetic. |
| [cache](./cache.svg)                     | 50,000 skewed LRU requests, capacity 1,000                      |        3,895 |            2,386, lru-cache | Moving hits to the head of the list was the largest sampled stack. A combined move operation gave overlapping timings across processes.                                                                  |
| [snapshot-set](./snapshot-set.svg)       | Construct, delete and re-add 100,000 values before any snapshot |        9,773 | 7,518, Set-backed reference | First registration stood out. Initializing its history with the first version improved three independent package workloads.                                                                              |
| [graph](./graph.svg)                     | BFS on 100,000 vertices with ten outgoing edges each            |        4,858 |              4,106, raw CSR | Almost all samples landed inside BFS. The raw loop returns the same outputs, but its edge storage is contiguous. The gap includes the layout difference.                                                 |
| [heap](./heap.svg)                       | Push 10,000 numbers into a fresh binary heap                    |       198.50 |             203.83, heap-js | The slowdown in the historical Node comparison did not reproduce on Bun.                                                                                                                                 |
| [disjoint-set](./disjoint-set.svg)       | Construct 100,000 object nodes and unite scattered pairs        |       14,135 |         59,660, Map of Sets | Union and registration dominate. This layout already wins against the generic baseline. The package also benchmarks an indexed layout for dense integer keys.                                            |

## Changes tested

The following results were recorded with the Vitest benchmark runner, before the move to `bun test`. Each implementation
ran in four fresh Bun processes in the order before, after, after, before, repeated twice. Each number is the median of
the four process p50s. The screening table above used separate runs and its absolute times differ. The machine was
shared during measurement. [Per-process timings and reference controls](./experiments.json)

| Experiment                                                    |   Before |    After | Decision                                                                                                                                                       |
| ------------------------------------------------------------- | -------: | -------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Snapshot-set, initialize the first toggle directly            |  8.78 ms |  7.82 ms | Kept. The four new process medians were below all four originals. Construction improved from 5.31 to 4.47 ms and mutation with snapshots from 9.36 to 8.36 ms. |
| Cache, splice an existing slot directly to the head           |  4.68 ms |  4.47 ms | Dropped. The observed ranges overlap and two of four adjacent pairs lost.                                                                                      |
| Compressed trie, skip the first edge comparison               | 10.51 ms | 10.20 ms | Dropped. The candidate ranged from 8.87 to 14.00 ms.                                                                                                           |
| Roaring bitset, use a fixed-step search                       | 13.95 ms | 14.88 ms | Dropped. All four candidate runs were slower.                                                                                                                  |
| Inverted index, visit a single matched posting range directly |  1.83 µs |  2.31 µs | Dropped. The public callback path got slower in all four processes.                                                                                            |

The candidate diffs themselves were not retained: each row names the change that was measured and the decision it
earned, and [the per-process timings](./experiments.json) hold the numbers. The kept snapshot-set change is
[profiled after the change](./snapshot-set-after.svg).

The trie benchmark now measures repeated queries whose caller already has the segments. The 10.67 → 7.19 ms comparison
used the same 10,000 queries and stored values in three fresh processes. Preparing the segments takes time and memory,
so the saving applies when callers can supply or reuse them. [Pre-split control flame graph](./trie-presplit.svg)

## Deque and inverted-index traversal

Both original flame graphs put most samples in generator resumption. The deque now walks the ring one slot at a time and
checks for mutation even on the step after the last value. The inverted index walks the offsets for one key directly in
the packed ID array. Both iterators release their traversal state when a caller leaves a loop early.

| Workload                              | Bun 1.4.4 before → after | Node 26.13.1 before → after |
| ------------------------------------- | -----------------------: | --------------------------: |
| Array deque, checksum 100,000 values  |             953 → 801 µs |              1,846 → 676 µs |
| Float64 deque, same checksum          |           1,018 → 841 µs |              1,788 → 660 µs |
| Packed postings, sum 256 matching IDs |           5.92 → 3.40 µs |              6.62 → 2.13 µs |

Each cell compares the median of four fresh-process Vitest p50s per revision against `9661292`, in the same alternating
order used above. The Node plain-array control varied substantially between processes.
[All process p50s, including controls](./iterator-timings.json)

In the separately warmed Bun profile, the array deque fell from 900 to 761 µs, with direct array iteration at 237 µs.
Packed postings fell from 1.57 to 1.01 µs, with the Map-of-arrays scan at 0.26 µs. An earlier general-purpose cursor
took 2.16 µs on the warmed postings workload despite an improvement in the short benchmark. Both retained cursors
produced the original checksums. [Deque flame graph after the change](./deque-after.svg) ·
[Postings flame graph after the change](./inverted-index-after.svg)

## Reproduce

The selection records the exact package benchmark, test name, candidate and reference. The profiler replaces
`benchmarkTest` and `bun:test`'s `test` with a collector, so the original fixture, assertions and synchronous benchmark
bodies run under Bun unchanged. It checks that both series write the same numeric result to the benchmark sink, warms
each series, then records twelve batches in alternating order. CPU sampling runs separately for 800 ms per series. Flame
widths represent stack samples within each run. The comparison plot uses the unprofiled timings.
[Selected workloads](./workloads.json) · [Raw timing batches and stacks](./raw) ·
[Combined Speedscope profiles](./profiles.speedscope.json)

Run from the repository root with the pinned Bun. The screening measurements used source revision `8ed4341`. The
retained snapshot-set optimization and the trie benchmark control have separate profiles. The following loop collects a
new survey of the current checkout.

```sh
survey=evidence/benchmarks/profiles/survey
mkdir -p /tmp/knotkit-profiles/raw
for module in deque heap cache bitset disjoint-set frequency-table graph inverted-index snapshot-set trie; do
  LC_ALL=en_US.UTF-8 bun --conditions=@knotkit/source scripts/benchmarks/profile-case.mjs \
    "$survey/workloads.json" "$module" "/tmp/knotkit-profiles/raw/$module.json" || exit 1
done
```

To render those samples, pass the path to Brendan Gregg's `flamegraph.pl`. This capture used FlameGraph revision
`41fee1f99f9276008b7cd112fca19dc3ea84ac32`.

```sh
uv run scripts/benchmarks/profile-report.py /tmp/knotkit-profiles /path/to/flamegraph.pl
```

For a fix comparison, run the matching package benchmark under `packages/` against each revision. This command selects
snapshot-set mutation.

```sh
LC_ALL=en_US.UTF-8 bun --bun run bench snapshot-set/__tests__/bench/snapshot-set.bench.ts \
  --testNamePattern='mutate, no snapshots \(N = 100,000\)$' --reporter=json --outputFile=/tmp/snapshot-run.json
```

The experiment patches apply to `8ed4341`. The inverted-index comparison adds its callback benchmark to both versions
before comparing the implementation change.

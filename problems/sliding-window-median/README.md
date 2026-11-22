# Sliding-window median

Find the lower median of each full window in a numeric sequence. This private workload measures the cost of sorting each
window from scratch, maintaining a sorted array, and maintaining an indexed skip list as the window slides.

## Origin

The sliding-window minimum workload asks for the smallest active item. The median needs the item at a specific rank, and
that rank can change when either end of the window changes. The sorted array gives a baseline for evaluating the indexed
skip list on the same updates. [Minimum workload](../sliding-window-minimum/README.md) ·
[Ordered map](../../packages/ordered-map)

## Usage

```ts
import { WindowWidth, sortedArrayMedians } from './src'

const medians: number[] = []
sortedArrayMedians([8, 1, 6, 2, 4], WindowWidth.make(4), (median) => medians.push(median))
// medians is [2, 2]
```

A width of four selects the second item in sorted order. Width one emits every input item. A width larger than the input
yields no visits. Equal values keep their input order, which matters for signed zeros. All scans accept infinities and
leave the input untouched. Supply a dense array and keep it stable during the scan.

`WindowWidth.make` rejects an invalid width with `SlidingWindowMedianInvalidInputError` with code `INVALID_WIDTH`. A
width must be a positive safe integer. A `NaN` anywhere in the input throws the same error with code `NAN_VALUE` before
the first visit.

### Terminal demo

Compare the original readings with the lower median as the window moves.

```sh
bun run demo:problem:sliding-window-median
```

![Four panels for window widths 3, 5, 7 and 9: a single input spike of 71 runs off the scale, while the lower median peaks at 22, 21, 20 and 20 and starts later as the window widens](./figures/rolling-median.png)

All three solvers emit the same lower median for every full window of this synthetic stream. Change the width to see
when the rolling result responds to a run of elevated values. Use sorting per window as a simple reference, or maintain
the order as the window moves. [Algorithm trade-offs](#algorithms)

## Algorithms

`sortWindowMedians` copies and sorts each window with a numeric comparator, then reads the item at zero-based rank
`floor((width - 1) / 2)`.

`sortedArrayMedians` sorts the first window once. Each slide uses binary search to find the first value equal to the
expired item and removes it, then inserts the incoming item after its equals. Rank lookup is constant time. A slide
takes O(log(width + 1)) comparisons and can move O(width) array items.

`orderedMapMedians(POSITION_MAP_PRESETS['indexed-skip-list'])` stores positions as keys and orders them by (value,
position). Each slide deletes the expired position, inserts the incoming one and selects the entry at the lower middle
rank. All scans use O(width) auxiliary space. The skip list takes expected O(log(width + 1)) time per slide with
independently sampled heights; the benchmark uses the default per-map seed of zero.
[Scans](./src/sliding-window-median.ts)

## Correctness

Seeded property tests count the window items strictly below and at or below each emitted median. Those counts must
straddle the target rank. A second property breaks ties by original position to verify the order of signed zeros,
including windows with repeated infinities. The dataset suite checks the length and SHA-256 of each benchmark input and
compares every output from both maintained structures with independently sorted windows across all five widths.
[Rank properties](./__tests__/unit/sliding-window-median.test.ts) ·
[Fixture conformance](./__tests__/dataset/conformance.test.ts)

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

From this directory, run `bun --bun run bench --reporter=json --outputFile=/tmp/sliding-median.json`. Each timing covers
a scan of 16,384 items and adds every emitted median to a checksum. The random and four-key duplicate-heavy streams use
SplitMix32 seed 20261119. Input generation runs outside the timer. Times are milliseconds per scan on an Apple M1 Pro
with Bun 1.4.0, taking the median p50 across three fresh processes. Each process warms up three times and measures ten
scans per case. [Fixture parameters](./fixtures/workloads.json) ·
[Benchmark](./__tests__/bench/sliding-window-median.bench.ts)

| Input           | Width | Sort each window (ms) | Sorted array (ms) | Indexed skip list (ms) |
| --------------- | ----: | --------------------: | ----------------: | ---------------------: |
| random          |     8 |                  4.21 |              2.18 |                   6.31 |
| random          |    32 |                 26.69 |              3.00 |                   8.20 |
| random          |   128 |                147.19 |              4.04 |                   9.48 |
| random          |  1024 |                     — |              6.85 |                  13.33 |
| random          |  4096 |                     — |             11.40 |                  15.70 |
| increasing      |     8 |                  1.48 |              1.09 |                   5.60 |
| increasing      |    32 |                  4.03 |              1.71 |                   6.96 |
| increasing      |   128 |                 14.35 |              2.45 |                   7.19 |
| increasing      |  1024 |                     — |              4.68 |                   7.88 |
| increasing      |  4096 |                     — |              8.41 |                   7.95 |
| duplicate-heavy |     8 |                  3.80 |              1.79 |                   5.91 |
| duplicate-heavy |    32 |                 22.83 |              2.46 |                   7.95 |
| duplicate-heavy |   128 |                115.71 |              3.41 |                   8.70 |
| duplicate-heavy |  1024 |                     — |              5.79 |                   9.31 |
| duplicate-heavy |  4096 |                     — |              9.90 |                   9.69 |

At widths 1,024 and 4,096, per-window sorting runs in the conformance suite only. The sorted array led across all three
streams through width 1,024 and on random input through width 4,096. At width 4,096 the skip list had the lower median
time on increasing and duplicate-heavy input. These are discrete widths measured on this runtime.

At width 4,096 the three process p50s ranged from 7.64–8.12 ms for the skip list and 8.39–8.53 ms for the array on
increasing input. On the four-key input the ranges were 9.28–9.76 ms and 9.86–9.91 ms respectively.

On increasing input, each window is already sorted. The maintained array removes the first item and appends the new
maximum. The two random streams replay the same draws, mapping them to 1,000 or four possible values.

### Bounded integer keys and WebAssembly SIMD

When the keys are integers in a known range, a median scan can maintain counts per key. The flat histogram searches the
counts in order. The Fenwick tree updates partial sums and selects by binary lifting. The handwritten WebAssembly tree
stores four cumulative child counts in each 128-bit vector. An update adds to a suffix of its lanes. A rank lookup
counts the lanes at or below the remaining rank to choose the next child. Each Wasm call scans the whole input.
[Scalar scans and memory layout](./__tests__/support/bounded-scans.ts) · [WAT kernel](./__tests__/wasm/median.wat)

From this directory run `bun run bench:bounded` for Bun. For a browser, run `bun run bench:bounded:build` and open
`build/bounded-median/index.html`. Both run the same bundle and emit JSON with milliseconds per scan. WABT assembles the
module at build time. Each runtime checks every output against the sorted-array scan outside the timer.
[Benchmark](./__tests__/bench/bounded-median.ts) ·
[Dataset and property checks](./__tests__/dataset/bounded-scans.test.ts)

The runner also measures the validated `knotkit/frequency-table` factories under `public-fenwick` and `public-flat`. The
historical Fenwick column uses the private unchecked baseline.

The table shows microseconds per scan of 16,384 items with width 32 on an Apple M1 Pro. Each cell is the median of three
fresh process medians under Bun 1.4.0 or headless Chrome 157.0.8103.79. Each process calibrates batches, rotates the
contenders, warms up for three rounds and measures nine. All contenders write to preallocated output. **Reuse** keeps
the scratch arrays or Wasm instance between scans. **Fresh** allocates those arrays or creates a Wasm instance and its
memory per scan. Both modes include reset and the Wasm input and output copies. Module construction from embedded bytes
is timed separately as `compileMs`.

| Runtime |  Keys | Storage | Histogram (µs) | Fenwick (µs) | Wasm SIMD (µs) |
| ------- | ----: | ------- | -------------: | -----------: | -------------: |
| Bun     | 1,000 | Reuse   |         10,204 |        2,291 |          1,355 |
| Bun     | 1,000 | Fresh   |          7,173 |        1,459 |          1,371 |
| Chrome  | 1,000 | Reuse   |          7,700 |        1,450 |            725 |
| Chrome  | 1,000 | Fresh   |          7,700 |        1,500 |            775 |
| Bun     |     4 | Reuse   |            123 |          436 |            129 |
| Bun     |     4 | Fresh   |            129 |          520 |          1,273 |
| Chrome  |     4 | Reuse   |            138 |          438 |            125 |
| Chrome  |     4 | Fresh   |            138 |          438 |            150 |

At width 32 the sweep tests 32, 64, 256, 1,024, 4,096 and 16,384 input items. With 1,000 possible keys, a reused Wasm
instance beat Fenwick in every process at every tested length from 1,024 on Bun and 4,096 on Chrome. With fresh storage,
that held from 16,384 on Bun and 4,096 on Chrome. Shorter results did not establish a consistent crossover. At width
4,096 on the full 1,000-key stream, the reused tree took 403 µs on Bun and 400 µs on Chrome, versus 888 µs and 775 µs
for Fenwick. Four keys favored the flat histogram across fresh scans on both engines. These comparisons measure the
complete layout and implementation together. Isolating the contribution of vector instructions would require a scalar
Wasm implementation of the same four-way tree.

## Layout

`src/` holds the scans and input validation. `fixtures/` records the input parameters. `__tests__/` contains the fixture
loader, rank and conformance tests, and benchmarks.

## License

[MIT](../../LICENSE).

# Sliding-window median

Find the lower median of each full window in a numeric sequence. This private workload measures the cost of sorting each
window from scratch and of maintaining one sorted array as the window slides.

## Origin

The sliding-window minimum workload asks for the smallest active item. The median needs the item at a specific rank, and
that rank can change when either end of the window changes. The sorted array gives a baseline for evaluating an
order-statistics tree on the same updates. [Minimum workload](../sliding-window-minimum/README.md) ·
[Ordered-map roadmap](../../FUTURE.md)

## Usage

```ts
import { sortedArrayMedians } from 'src'

const medians: number[] = []
sortedArrayMedians([8, 1, 6, 2, 4], 4, (median) => medians.push(median))
// medians is [2, 2]
```

A width of four selects the second item in sorted order. Width one emits every input item. A width larger than the input
yields no visits. Equal values keep their input order, which matters for signed zeros. Both scans accept infinities and
leave the input untouched. Supply a dense array and keep it stable during the scan.

An invalid width throws `SlidingWindowMedianInvalidInputError` with code `INVALID_WIDTH`. A width must be a positive
safe integer. A `NaN` anywhere in the input throws the same error with code `NAN_VALUE` before the first visit.

## Algorithms

`sortWindowMedians` copies and sorts each window with a numeric comparator, then reads the item at zero-based rank
`floor((width - 1) / 2)`.

`sortedArrayMedians` sorts the first window once. Each slide uses binary search to find the first value equal to the
expired item and removes it, then inserts the incoming item after its equals. Rank lookup is constant time. A slide
takes O(log(width + 1)) comparisons and can move O(width) array items. Both scans use O(width) auxiliary space. Each
algorithm uses native arrays. The benchmark accepts either scan through the same visitor contract.
[Scans](./src/sliding-window-median.ts)

## Correctness

Seeded property tests count the window items strictly below and at or below each emitted median. Those counts must
straddle the target rank. A second property breaks ties by original position to verify the order of signed zeros,
including windows with repeated infinities. The dataset suite checks the length and SHA-256 of each benchmark input and
compares every output from the two scans. [Rank properties](./__tests__/unit/sliding-window-median.test.ts) ·
[Fixture conformance](./__tests__/dataset/conformance.test.ts)

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

From this directory, run `bun --bun run bench --reporter=json --outputFile=/tmp/sliding-median.json`. Each timing covers
a scan of 16,384 items and adds every emitted median to a checksum. The random and four-key duplicate-heavy streams use
SplitMix32 seed 20261119. Input generation runs outside the timer. Times are milliseconds per scan on an Apple M1 Pro
with Bun 1.4.0, taking the median p50 across three fresh processes. Each process warms up three times and measures ten
scans per case. [Fixture parameters](./fixtures/workloads.json) ·
[Benchmark](./__tests__/bench/sliding-window-median.bench.ts)

| Input           | Width | Sort each window (ms) | Update sorted array (ms) |
| --------------- | ----: | --------------------: | -----------------------: |
| random          |     8 |                  4.15 |                     2.09 |
| random          |    32 |                 26.42 |                     2.90 |
| random          |   128 |                145.00 |                     3.94 |
| increasing      |     8 |                  1.54 |                     1.06 |
| increasing      |    32 |                  4.05 |                     1.65 |
| increasing      |   128 |                 14.36 |                     2.36 |
| duplicate-heavy |     8 |                  3.71 |                     1.75 |
| duplicate-heavy |    32 |                 22.50 |                     2.41 |
| duplicate-heavy |   128 |                111.08 |                     3.22 |

On increasing input, each window is already sorted. The maintained array removes the first item and appends the new
maximum. The two random streams replay the same draws, mapping them to 1,000 or four possible values.

## Layout

`src/` holds the scans and input validation. `fixtures/` records the input parameters. `__tests__/` contains the fixture
loader, rank and conformance tests, and benchmarks.

## License

[MIT](../../LICENSE).

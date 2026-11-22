# Sliding-window minimum

Find the leftmost smallest item in each full window of a sequence. Report the first minimum, then emit a new
`(value, position)` pair only when its position changes. This private workload compares rescanning on expiry with a
monotonic deque backed by either storage layout from `knotkit/deque`.

## Origin

isONclust applies this rule to overlapping k-mers. Its scanner keeps the current minimum, rescans when it expires, and
selects the first occurrence among ties. Here the input already contains the ordered items. A width of `w` items
corresponds to `w_size - k_size + 1` k-mers in the original code. The baseline tracks the minimum's index directly and
finds the value and position in one pass.
[Upstream scanner](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/modules/cluster.py#L15-L37)

## Usage

```ts
import { WindowWidth, monotonicDequeMinima, POSITION_DEQUE_PRESETS } from './src'

const scan = monotonicDequeMinima(POSITION_DEQUE_PRESETS.array)
const minima: [number, number][] = []
scan(
  [4, 1, 1, 3, 2],
  WindowWidth.make(3),
  (a, b) => a - b,
  (value, position) => minima.push([value, position]),
)
// minima is [[1, 1], [1, 2]]
```

The two equal values produce separate events when the older position expires. A width of one emits every input position.
A width larger than the sequence emits nothing. `WindowWidth.make` rejects an invalid width with
`SlidingWindowMinimumInvalidInputError` with code `INVALID_WIDTH`. Keep the input stable during the scan and supply a
comparator that defines a total order.

### Terminal demo

Use comparator calls to choose a minimum method when every window minimum expires.

```sh
bun run demo:problem:sliding-window-minimum
```

![On increasing input, rescanning grows to 447 times the deque's comparator calls at width 512 while the deque stays at about one call per item; on seeded random input the two stay within 1.2 times of each other](./figures/minimum-comparisons.png)

On an increasing sequence of 4,096 items, the minimum expires at every step. At width 512 the rescan makes 1,831,935
comparisons and the monotonic deque makes 4,095. These are comparator counts for the constructed input. On seeded random
input of the same length, the rescan makes 9,705 comparisons at width 512 and the deque 8,164. The rescan remains useful
when minima rarely expire or extra storage is constrained.

## Injected layouts

The baseline `rescanMinima` needs one minimum index and O(1) auxiliary space. An increasing input forces it to scan each
new window, taking O(n × width) comparisons.

`monotonicDequeMinima` holds up to `width` positions in nondecreasing value order. It drops expired positions at the
front and removes strictly larger values from the back before adding each new position. Equal values stay in their
original order, so the front identifies the leftmost minimum. Each position enters once and leaves at most once. Each
successful back comparison removes one position, and at most one unsuccessful comparison ends the loop per item. This
gives O(n) comparisons across the scan. The same algorithm runs with both `array` and `float64-array` presets.
[Algorithm](./src/sliding-window-minimum.ts) · [Deque layouts](../../packages/deque/README.md)

## Correctness

The independent reference takes each full window, finds its numerical minimum, takes the first matching index and emits
changes in that absolute position. Both deque layouts and the baseline are checked against every pair from the reference
on the benchmark fixtures. Seeded property tests sweep every width from one through input length plus one on short,
tie-heavy sequences. The dataset test pins the length and SHA-256 of each generated input.
[Reference](./__tests__/support/scans.ts) · [Conformance](./__tests__/dataset/conformance.test.ts)

A one-time comparison with the pinned upstream function also matched all three scans on 9,230 cases covering every
string over `a` and `b` of lengths 1 through 8, substring lengths 1 through 3 that fit, and every complete window width.
[Upstream function](https://github.com/ksahlin/isONclust/blob/1c65682a9ff462aec4ce7873bf76a9754d18c877/modules/cluster.py#L15-L37)

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

From this directory, run `bun --bun run bench --reporter=json --outputFile=/tmp/sliding-minimum.json`. Each timed sample
scans 16,384 numbers, adding each emitted value and position to a checksum. Each row uses 5 warmups and 20 measured
scans. Times below are milliseconds per scan, taking the median p50 of three fresh Bun 1.4.0 processes on an Apple M1
Pro. A separate untimed scan counts calls to the value comparator. Both deque layouts make the same comparisons. The
random and four-key duplicate-heavy inputs use SplitMix32 seed 20261119. [Fixture parameters](./fixtures/workloads.json)
· [Timed cases](./__tests__/bench/sliding-window-minimum.bench.ts)

| Input           | Width | Rescan comparisons/item | Deque comparisons/item | Rescan ms | Array deque ms | Float64 deque ms |
| --------------- | ----: | ----------------------: | ---------------------: | --------: | -------------: | ---------------: |
| random          |     8 |                   1.755 |                  1.750 |     0.105 |          0.838 |            0.700 |
| random          |    32 |                   1.959 |                  1.938 |     0.039 |          1.073 |            1.175 |
| random          |   128 |                   2.069 |                  1.984 |     0.036 |          0.884 |            0.984 |
| increasing      |     8 |                   6.997 |                  1.000 |     0.585 |          0.459 |            0.515 |
| increasing      |    32 |                  30.941 |                  1.000 |     1.924 |          0.458 |            0.511 |
| increasing      |   128 |                 126.016 |                  1.000 |     8.357 |          0.475 |            0.516 |
| decreasing      |     8 |                   1.000 |                  1.000 |     0.239 |          0.452 |            0.553 |
| decreasing      |    32 |                   1.000 |                  1.000 |     0.243 |          0.448 |            0.539 |
| decreasing      |   128 |                   1.000 |                  1.000 |     0.236 |          0.451 |            0.555 |
| duplicate-heavy |     8 |                   2.736 |                  1.675 |     0.596 |          0.844 |            0.953 |
| duplicate-heavy |    32 |                   8.507 |                  1.749 |     1.302 |          0.870 |            0.971 |
| duplicate-heavy |   128 |                  32.285 |                  1.749 |     0.924 |          0.845 |            0.946 |

Increasing input forces a rescan at every slide. At width 128 the array deque took about 0.48 ms versus 8.36 ms for
rescanning. Random input at the same width needed about two comparisons per item for either algorithm, and rescanning
was faster. These timings cover numeric keys and exclude k-mer construction and string comparison.

## Layout

`src/` holds the two scans and their injected deque contract. `fixtures/` records the synthetic input parameters.
`__tests__/` holds the independent reference, fixture loader, unit and dataset tests, and benchmark.

## License

[MIT](../../LICENSE).

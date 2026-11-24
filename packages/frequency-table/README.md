# `knotkit/frequency-table`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/frequency-table/)

Keep exact frequencies for integer keys in a known range. Both layouts support changing one frequency, summing a range,
and selecting a key by rank while observations enter and leave a window.

## Install

```bash
npm install knotkit
```

The package is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { fenwickFrequencyTable } from 'knotkit/frequency-table'

const counts = fenwickFrequencyTable(10)
counts.add(2, 2)
counts.add(7)
counts.add(9)
counts.count(2) // 2
// Sorted observations are [2, 2, 7, 9].
counts.at(Math.floor((counts.size - 1) / 2)) // 2, the lower median
counts.rangeSum(2, 8) // 3
counts.add(2, -1)
counts.at(-1) // 9, the largest observed key
```

### Demo

Compare how many counters each layout visits for a prefix sum and a point update.

Run `bun run demo:frequency-table` from the repository root to compare prefix sums or point updates.

![At 8,192 keys, the longest prefix costs Fenwick 13 counter reads against 8,191 for the flat table, while updating key zero costs Fenwick 14 counter writes against 1.](./figures/prefix-and-update-cost.png)

The model counts counters visited for power-of-two capacities. A prefix just below capacity keeps every low bit set, so
Fenwick reads one counter per bit. Point updates show the trade-off in the opposite direction. Both panels share one log
scale, so the read savings and the write cost compare directly. [Layout bounds](#performance)

## Choose an implementation

Use `fenwickFrequencyTable(capacity)` when range sums or rank selections repeatedly span many keys. Use
`flatFrequencyTable(capacity)` when the domain is small or most operations update or read individual keys. Both return a
`FrequencyTable` with identical bounds, totals and failure behavior.

## API

| Operation              | Result                                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Both factories         | Empty table for integer keys in `[0, capacity)`. Capacity is an integer from 0 through 2³¹ − 1, subject to available memory. |
| `size`, `capacity`     | Total number of occurrences and fixed number of addressable keys.                                                            |
| `add(key, delta = 1)`  | Apply a signed safe-integer delta. A frequency can reach zero.                                                               |
| `count(key)`           | Exact occurrences of the key, including zero.                                                                                |
| `prefixSum(end)`       | Sum in `[0, end)`. At zero this returns zero and at capacity it returns the total.                                           |
| `rangeSum(start, end)` | Sum in `[start, end)`. Equal bounds give zero.                                                                               |
| `at(position)`         | Return the key at that sorted position, counting every occurrence. Zero selects the smallest and −1 the largest.             |
| `clear()`              | Zero all frequencies and retain capacity.                                                                                    |

`FREQUENCY_TABLE_KINDS` and `__FREQUENCY_TABLE_LAYOUTS` enumerate and construct the `fenwick` and `flat` layouts.

## Errors

`FrequencyTableInvalidInputError` carries one of the following codes. Failed updates preserve the previous counts.

| Code               | Cause                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `INVALID_CAPACITY` | Capacity lies outside the supported integer domain.                                             |
| `INVALID_INDEX`    | Key outside `[0, capacity)`, position outside `[-size, size)`, or a noninteger key or position. |
| `INVALID_RANGE`    | Noninteger bounds or a violation of `0 ≤ start ≤ end ≤ capacity`.                               |
| `INVALID_DELTA`    | Delta is not a safe integer.                                                                    |
| `COUNT_UNDERFLOW`  | Removal exceeds this key's current frequency.                                                   |
| `COUNT_OVERFLOW`   | The new total exceeds 2³² − 1.                                                                  |

## Performance

For capacity C, the counters occupy 4(C + 1) bytes in Fenwick and 4C bytes in flat storage. Both layouts read `size` and
`capacity` in O(1) time. Construction and clearing cost O(C + 1).

| Operation               | Fenwick       | Flat                |
| ----------------------- | ------------- | ------------------- |
| Update or count one key | O(log(C + 1)) | O(1)                |
| Prefix sum              | O(log(C + 1)) | O(end + 1)          |
| Range sum               | O(log(C + 1)) | O(end − start + 1)  |
| Select by rank          | O(log(C + 1)) | O(selected key + 1) |

Run `bun --bun run bench` from this directory to compare interleaved updates and prefix sums, and individual count
reads, against a flat histogram. The sliding-window workload also exercises updates, expiry, and rank selection through
both public factories. [Package benchmark](./__tests__/bench/frequency-table.bench.ts) ·
[Median workload](../../problems/sliding-window-median/README.md#bounded-integer-keys-and-webassembly-simd)

## How it works

The flat layout stores each frequency at its key and walks consecutive counters for sums or selection.

In the Fenwick layout, one-based counter i covers the last `i & -i` keys ending at the exclusive bound i. Prefix sums
remove the lowest set bit to visit disjoint blocks. An update follows the enclosing blocks. Selection descends powers of
two, skipping a block when its count fits within the remaining zero-based rank. Nonnegative frequencies make these skips
valid.

The bounded TLA+ check compares both implementations with individual key counts after every sequence of up to four
insertions, removals, and clears over keys 0, 3, and 4. In a negative control, changing the selection test from `<=` to
`<` returned key 0 after a single insertion of key 3. Run `bun run check:structures frequency-table` from the repository
root. [Reference model](../../verification/models/FrequencyTable.tla) ·
[Property tests](./__tests__/unit/frequency-table.props.test.ts)

## References

Peter M. Fenwick, 1994. [A new data structure for cumulative frequency tables](https://doi.org/10.1002/spe.4380240306).

## License

[MIT](../LICENSE).

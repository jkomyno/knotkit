# `knotkit/ordered-map`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/ordered-map/)

Keep key-value entries sorted by a caller-supplied total order. Look up by key, select by position, count keys at or
below a bound, or walk a half-open range while the collection changes between queries.

## Install

```sh
npm install knotkit
```

ESM only. Runs in browsers, Node.js 22.12 and later, and Bun.

## Use

This example orders finite numeric scores.

```ts
import { indexedSkipListOrderedMap } from 'knotkit/ordered-map'

const scores = indexedSkipListOrderedMap<number, string>((a, b) => a - b)
scores.set(30, 'Ada')
scores.set(10, 'Lin')
scores.set(20, 'Sam')
scores.at(1) // [20, 'Sam']
scores.rank(25) // 2
Array.from(scores.entries(10, 30)) // [[10, 'Lin'], [20, 'Sam']]
```

### Demo

Compare the work of a rank query with walking the sorted keys to its bound.

Run `bun run demo:ordered-map` from the repository root to compare rank-query work.

![At 2,048 keys, an indexed rank query makes about 21 comparisons, growing like log2(n), while a sequential scan makes about 992.](./figures/rank-comparisons.png)

For each size the demo counts comparisons over 128 bounds generated with SplitMix32 seed 42. The baseline walks sorted
keys to the bound. An indexed map also maintains order through insertion and deletion.
[Indexed reads and median benchmarks](#performance)

## API

`indexedSkipListOrderedMap<K, V>(order, random?)` creates an empty map. Comparator equality identifies a key. Keep the
comparator, keys and their relative order stable, and keep both callbacks free of writes to the map. Each map defaults
to its own `splitmix32(0)`. For numeric keys that include NaN, use `numberOrder` from `knotkit/heap`. Inject a source of
fractions in [0, 1) to choose a different sequence of tower heights.

| Operation                          | Result                                                                                       |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| `set(key, value)`                  | Insert or replace a value. Replacement retains the original key object and consumes no draw. |
| `get(key)`, `has(key)`             | Read the value or test membership, including when the stored value is `undefined`.           |
| `delete(key)`                      | Return whether an entry was removed.                                                         |
| `rank(key)`                        | Count keys at or below the key, including when the key is absent.                            |
| `at(position)`                     | Read a fresh key-value pair. Zero selects the smallest key and −1 the largest.               |
| `entries()`, `[Symbol.iterator]()` | Walk all entries in comparator order.                                                        |
| `entries(start, end)`              | Walk entries from start inclusive to end exclusive. Equal or reversed bounds yield nothing.  |
| `size`, `kind`                     | Read the entry count and the layout name, `indexed-skip-list`.                               |

## Errors

`OrderedMapInvalidInputError` carries one of three codes. `INVALID_INDEX` means the requested position is fractional or
outside the map. `INVALID_SOURCE_VALUE` means the source returned an invalid draw. Both leave the map intact.
`MODIFIED_DURING_ITERATION` means a set or successful deletion occurred between iterator creation and advancement. A
completed iterator stays exhausted.

## Performance

Under independent uniform draws, a search, insertion, deletion or positional read takes expected O(log n) time for sizes
within the 32-bit height sampler's design range. Worst-case time is O(n). A bounded walk costs one search plus O(k) for
k results. Full iteration takes O(n). Towers use expected O(n) space. A fixed seed makes a run reproducible. For key
sequences chosen with knowledge of that seed, inject an independent source to randomize tower placement.

Run `bun --bun run bench` here for positional reads against direct indexing into a sorted array. The sliding-window
median workload measures insertion, expiry and selection together across five widths.
[Median benchmarks](../../problems/sliding-window-median/README.md#benchmarks)

## How it works

Level zero links every key in order. Higher levels skip keys. Each forward span counts base-level positions crossed,
with the head at position zero and an absent destination at the map size. Insertion splits the spans it joins and
increments the spans that cross it. Deletion joins or shortens those spans. Selection adds spans while the next jump
stays before the requested entry.

The bounded TLA+ check compares the public map with a three-key reference after every history of up to four writes or
deletions under three tower-height schedules. Dafny verifies the span update arithmetic and proves the complete
positional search selects the requested entry given valid spans. [TLA+ model](../../verification/models/OrderedMap.tla)
· [Proof scope](../../verification/proofs/README.md#indexed-skip-list)

## References

William Pugh describes positional skip-list searches using forward distances in section 3.4 of
[A Skip List Cookbook](https://drum.lib.umd.edu/items/56c44671-3973-46b6-9e52-f71dc95af178).

## License

[MIT](../LICENSE).

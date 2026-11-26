# `knotkit/ordered-map`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/ordered-map/)

Keep key-value entries sorted by a caller-supplied total order, as a B-tree or an indexed skip list. Look up by key,
select by position, count keys at or below a bound, find the nearest key at or above or at or below a probe, or walk all
entries, a half-open range, or everything from a start key onward in either direction while the collection changes
between queries.

## Install

```sh
npm install knotkit
```

ESM only. Runs in browsers, Node.js 22.12 and later, and Bun.

## Use

This example orders finite numeric scores.

```ts
import { bTreeOrderedMap } from 'knotkit/ordered-map'

const scores = bTreeOrderedMap<number, string>((a, b) => a - b)
scores.set(30, 'Ada')
scores.set(10, 'Lin')
scores.set(20, 'Sam')
scores.at(1) // [20, 'Sam']
scores.rank(25) // 2
scores.ceiling(25) // [30, 'Ada']
scores.floor(25) // [20, 'Sam']
Array.from(scores.entries(15)) // [[20, 'Sam'], [30, 'Ada']]
Array.from(scores.entriesReverse()) // [[30, 'Ada'], [20, 'Sam'], [10, 'Lin']]
```

### Demo

Compare the work of a rank query with walking the sorted keys to its bound.

Run `bun run demo:ordered-map` from the repository root to compare rank-query work.

![At 2,048 keys, an indexed rank query makes about 21 comparisons, growing like log2(n), while a sequential scan makes about 992.](./figures/rank-comparisons.png)

For each size the demo counts comparisons over 128 bounds generated with SplitMix32 seed 42. The baseline walks sorted
keys to the bound. An indexed map also maintains order through insertion and deletion.
[Indexed reads and median benchmarks](#performance)

## Choose an implementation

Both layouts implement the same `OrderedMap` contract and return the same answers in the same order; they differ in how
they lay entries out and whether they draw randomness.

| Fact you have                                                                                | Layout                      |
| -------------------------------------------------------------------------------------------- | --------------------------- |
| keys change between point, rank, selection or range queries, with no random source to inject | `bTreeOrderedMap`           |
| the layout must come from an injected `RandomSource`, such as replaying a seeded skip list   | `indexedSkipListOrderedMap` |
| only keyed lookup with identity equality                                                     | `Map`                       |
| an immutable block of sorted byte-keyed entries                                              | `knotkit/sorted-block`      |

`b-tree` is the recommended default and the first entry in `ORDERED_MAP_KINDS`. It has worst-case logarithmic bounds,
needs no random source, and ran the [16,384-key layout comparison](#performance) 1.4 to 4.5 times faster than
`indexed-skip-list`. The skip list stays for callers who inject tower heights.

`ORDERED_MAP_KINDS` lists every `kind` this package ships, and `__ORDERED_MAP_LAYOUTS` maps each to a factory taking
only the order, so a sweep covers a layout added later without an edit:

```ts
import { numberOrder } from 'knotkit/heap'
import { ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS } from 'knotkit/ordered-map'
import { layoutRows } from 'knotkit/testing'

for (const [kind, create] of layoutRows(ORDERED_MAP_KINDS, __ORDERED_MAP_LAYOUTS)) {
  const map = create<number, string>(numberOrder)
  map.set(1, 'one')
  console.log(kind, map.ceiling(0))
}
```

## API

`bTreeOrderedMap<K, V>(order)` and `indexedSkipListOrderedMap<K, V>(order, random?)` create an empty map. Comparator
equality identifies a key. Keep the comparator, keys and their relative order stable, and keep callbacks free of writes
to the map. For numeric keys that include NaN, use `numberOrder` from `knotkit/heap`. Each skip list defaults to its own
`splitmix32(0)`; inject a source of fractions in [0, 1) to choose a different sequence of tower heights. The B-tree is
deterministic and takes no random source.

| Operation                          | Result                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| `set(key, value)`                  | Insert or replace a value. Replacement keeps the original key object and draws no tower height. |
| `get(key)`, `has(key)`             | Read the value or test membership, including when the stored value is `undefined`.              |
| `delete(key)`                      | Return whether an entry was removed.                                                            |
| `rank(key)`                        | Count keys at or below the key, including when the key is absent.                               |
| `at(position)`                     | Read a fresh key-value pair. Zero selects the smallest key and −1 the largest.                  |
| `ceiling(key)`                     | Read the entry with the smallest key at or above `key`, or `undefined` when none is.            |
| `floor(key)`                       | Read the entry with the largest key at or below `key`, or `undefined` when none is.             |
| `entries()`, `[Symbol.iterator]()` | Walk all entries in ascending comparator order.                                                 |
| `entries(start)`                   | Walk entries from start inclusive to the largest key.                                           |
| `entries(start, end)`              | Walk entries from start inclusive to end exclusive. Equal or reversed bounds yield nothing.     |
| `entriesReverse(...bounds)`        | Walk exactly the entries `entries(...bounds)` walks, in descending comparator order.            |
| `size`, `kind`                     | Read the entry count and the layout name, `b-tree` or `indexed-skip-list`.                      |

## Errors

`OrderedMapInvalidInputError` carries one of three codes. `INVALID_INDEX` means the requested position is fractional or
outside the map. `INVALID_SOURCE_VALUE` means a skip list's source returned an invalid draw. Both leave the map intact.
`MODIFIED_DURING_ITERATION` means a set or successful deletion occurred between iterator creation, forward or reverse,
and advancement. A completed iterator stays exhausted.

## Performance

`b-tree` bounds every search, insertion, deletion, positional read, `ceiling` and `floor` by O(log n) in the worst case.
An insertion or deletion also shifts up to 64 entries inside one leaf. A bounded walk in either direction costs one
descent plus O(k) for k results. Full iteration takes O(n). Leaves and branches are at least half full, so the tree
holds O(n) space in a few large arrays rather than one object per entry.

`indexed-skip-list` takes expected O(log n) time for the same operations under independent uniform draws, for sizes
within the 32-bit height sampler's design range. Worst-case time is O(n). Towers use expected O(n) space. A fixed seed
makes a run reproducible. For key sequences chosen with knowledge of that seed, inject an independent source to
randomize tower placement.

Run `bun --bun run bench` here for a MemTable-shaped workload over 16,384 uint31 keys. Each cell is the median across
three fresh processes of the per-process p50, measured over 30 iterations after 3 warmups on an Apple M1 Pro with Bun
1.4.4. [Benchmark](./__tests__/bench/ordered-map.bench.ts)

| Workload                                       | `b-tree` | `indexed-skip-list` | Ratio |
| ---------------------------------------------- | -------: | ------------------: | ----: |
| `set` 16,384 random keys into an empty map     |  2.89 ms |             8.15 ms |  2.8× |
| `set` 16,384 ascending keys into an empty map  |  1.33 ms |             3.36 ms |  2.5× |
| `set` then `delete` 16,384 random keys         |  6.04 ms |            17.18 ms |  2.8× |
| 1,024 `get` calls                              |   126 µs |              562 µs |  4.5× |
| 256 `entries(start, end)` scans of 64 entries  |   464 µs |              954 µs |  2.1× |
| 256 `entriesReverse(start, end)` scans of 64   |   429 µs |              596 µs |  1.4× |
| 1,024 `rank` calls                             |   125 µs |              566 µs |  4.5× |
| 1,024 `at` calls (sorted array index: 15.5 µs) |   170 µs |              351 µs |  2.1× |

The B-tree node capacity of 64 came from the same workload at 100,000 keys: capacities from 32 to 128 stayed within
measurement noise of each other, 16 was slower on point reads, and 256 was slower on deletion. The sliding-window median
workload measures insertion, expiry and selection together across five widths.
[Median benchmarks](../../problems/sliding-window-median/README.md#benchmarks)

### When a native collection is enough

All containers are built before timing. Each layout uses the same keys, hits and intervals from SplitMix32 seed 42.

**1,024 exact lookups, all hits (µs per batch)**

| Stored keys | Native Map | B-tree | Indexed skip list |
| ----------: | ---------: | -----: | ----------------: |
|         256 |         15 |    120 |                88 |
|       4,096 |          7 |    107 |               203 |
|      16,384 |          9 |    112 |               327 |

**256 half-open range scans of 64 entries, summing the values (µs per batch)**

| Stored keys | Native Map filter | Sorted pairs | B-tree | Indexed skip list |
| ----------: | ----------------: | -----------: | -----: | ----------------: |
|         256 |               777 |           80 |    488 |               609 |
|       4,096 |             9,346 |           63 |    475 |               770 |
|      16,384 |            36,296 |           62 |    491 |             1,984 |

A native `Map` was fastest for exact lookups. For a range sum, its `forEach` visits every key in insertion order. At
16,384 keys, the B-tree was 74× faster on this workload because it can seek to the first key and follow its leaves. A
pre-sorted array of key-value pairs was fastest for scans. It binary-searches for the start and reads consecutive
values, but inserting a key can shift the rest of the array. The timings exclude insertions and index construction.

Values are whole microseconds per batch, the median of three fresh-process p50s on an Apple M1 Pro with Bun 1.4.4 (3
warmups and 30 timed iterations per process). To repeat, run this command three times from `packages/`:

```sh
bun --bun run bench ordered-map/__tests__/bench/ordered-map.bench.ts --testNamePattern='^(get|entries) ' --reporter=json --outputFile=ordered-map-results.json
```

## How it works

`b-tree` is a B+ tree. Leaves hold up to 64 entries in parallel key and value arrays and link to both neighbours, so a
walk in either direction moves leaf to leaf without re-descending. Each branch holds up to 64 children, a separator
equal to the first key under each child after the first, and the entry count under each child. Search routes by binary
search on separators. Rank adds the counts of the children left of the route, and selection subtracts them until the
position falls inside a child. An overfull node splits in half and passes its new sibling up; an underfull one borrows
from or merges with a sibling, and a root left with one child is replaced by it. Deleting a leaf's first key rewrites
the one separator that named it.

`indexed-skip-list` links every key in order at level zero, in both directions. Higher levels skip keys. Each forward
span counts base-level positions crossed, with the head at position zero and an absent destination at the map size.
Insertion splits the spans it joins and increments the spans that cross it. Deletion joins or shortens those spans.
Selection adds spans while the next jump stays before the requested entry. A reverse walk starts from the predecessor of
the first key at or above its end bound.

The bounded TLA+ check compares both layouts with a reference map after every history of writes, replacements and
deletions, probing `get`, `rank`, `at`, `ceiling`, `floor`, and every forward and reverse walk over every pair of
bounds. The skip list runs three keys through depth four under three tower-height schedules. The B-tree runs its public
capacities, then the same code with two-entry leaves and three-child branches, and with one-entry leaves over four keys
through depth five, so leaf splits, borrows and merges, branch splits and merges, and root growth and collapse all
occur; that replay also asserts the tree's shape after every step. Branch borrows need five keys, so the property tests
with the same small capacities cover them, checking the tree's shape after every generated write and deletion. Dafny
verifies the skip list's span update arithmetic and proves the complete positional search selects the requested entry
given valid spans. [TLA+ model](../../verification/models/OrderedMap.tla) ·
[Proof scope](../../verification/proofs/README.md#indexed-skip-list)

## References

Douglas Comer surveys B-trees and the B+ tree variant with entries in linked leaves in
[The Ubiquitous B-Tree](https://doi.org/10.1145/356770.356776). William Pugh describes positional skip-list searches
using forward distances in section 3.4 of
[A Skip List Cookbook](https://drum.lib.umd.edu/items/56c44671-3973-46b6-9e52-f71dc95af178).

## License

[MIT](../LICENSE).

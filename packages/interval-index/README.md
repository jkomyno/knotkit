# `knotkit/interval-index`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/interval-index&style=flat-square)](https://bundlejs.com/?q=knotkit%2Finterval-index)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/interval-index/)

`knotkit/interval-index` indexes closed intervals `[start, end]` whose endpoints compare under an `Order<K>` you supply,
and finds every interval that holds a point or overlaps a range. Each interval gets a numeric id when it is added, so
identical intervals coexist and any one of them can be deleted later.

It is the routing primitive of an LSM tree: every SSTable carries `[minKey, maxKey]` fence pointers, a level-0 read asks
which tables may hold a key, and a compaction asks which tables in the next level overlap its input. The same index
answers which bookings, leases, or time windows cover a moment or overlap a span. Keys can be numbers, strings, or byte
strings ordered by `compareBytes` from [`knotkit/key-encoding`](../key-encoding/README.md).

## Install

```bash
npm install knotkit
```

`knotkit/interval-index` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { augmentedRedBlackIntervalIndex } from 'knotkit/interval-index'
import { compareBytes } from 'knotkit/key-encoding'

const key = (text: string): Uint8Array => new TextEncoder().encode(text)

// Level-0 tables, each routed by its [minKey, maxKey] fence pointers.
const tables = augmentedRedBlackIntervalIndex<Uint8Array, string>(compareBytes)
const first = tables.add(key('apple'), key('cherry'), 'sst-1')
tables.add(key('banana'), key('date'), 'sst-2')
tables.add(key('fig'), key('grape'), 'sst-3')

// A point read probes every table whose fences hold the key, oldest start first.
const probes = [...tables.atPoint(key('blueberry'))].map((entry) => entry.value) // ['sst-1', 'sst-2']

// A compaction of [cherry, fig] must read every table overlapping it; touching endpoints overlap.
const inputs = [...tables.overlapping(key('cherry'), key('fig'))].map((entry) => entry.value) // ['sst-1', 'sst-2', 'sst-3']

// Compaction retires a table by the id add returned.
tables.delete(first) // true
tables.size // 2
```

## Choose an implementation

Both layouts store the same entries, assign the same ids, and yield the same results in the same order; they differ in
what a change costs. Pick on how often the set changes between queries.

| Fact you have                                                                              | Layout                           |
| ------------------------------------------------------------------------------------------ | -------------------------------- |
| intervals are added and deleted between queries, and the set holds more than a few hundred | `augmentedRedBlackIntervalIndex` |
| the set is built once, or changes rarely relative to the queries run against it            | `sortedArrayIntervalIndex`       |
| fewer than about a hundred intervals                                                       | either; a linear scan is as fast |
| only single keys, not ranges, are stored                                                   | `knotkit/ordered-map`            |

`augmented-red-black-tree` is the recommended default, and it is the first entry in `INTERVAL_INDEX_KINDS`: every
operation stays logarithmic whatever the mix, while `sorted-array` answers a static query 1.1 to 1.7 times faster and
pays a full rebuild on the first query after an out-of-order add or a deletion. A wrong `augmented-red-black-tree`
choice costs a constant factor; a wrong `sorted-array` choice costs a sort per query.

`INTERVAL_INDEX_KINDS` lists every `kind` this package ships, and `__INTERVAL_INDEX_LAYOUTS` maps each to its factory,
so a sweep covers a layout added later without an edit:

```ts
import { numberOrder } from 'knotkit/heap'
import { INTERVAL_INDEX_KINDS, __INTERVAL_INDEX_LAYOUTS } from 'knotkit/interval-index'
import { layoutRows } from 'knotkit/testing'

for (const [kind, create] of layoutRows(INTERVAL_INDEX_KINDS, __INTERVAL_INDEX_LAYOUTS)) {
  console.log(kind, [...create(numberOrder, [[1, 5, 'a']]).atPoint(3)].length)
}
```

## API

`augmentedRedBlackIntervalIndex<K, V>(order, initialEntries?)` and
`sortedArrayIntervalIndex<K, V>(order, initialEntries?)` return an `IntervalIndex<K, V>`. `order` is an `Order<K>` from
[`knotkit/heap`](../heap/README.md), such as `numberOrder` or `compareBytes`; keep it a stable total order, keep stored
keys unchanged, and keep it free of writes to the index. `initialEntries` is an iterable of `[start, end, value]`
tuples, which take ids `0, 1, …` in input order.

An `IntervalEntry<K, V>` is a frozen `{ id, start, end, value }`. The index hands out the object it stores.

| Member                             | Description                                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `kind`                             | `'augmented-red-black-tree'` or `'sorted-array'`                                                       |
| `size`                             | Number of stored entries                                                                               |
| `add(start, end, value)`           | Store `[start, end]` and return its id: larger than every earlier id, never reused, even after `clear` |
| `delete(id)`                       | Remove the entry with `id` and report whether it existed                                               |
| `has(id)`, `get(id)`               | Whether an entry with `id` is stored, and the entry or `undefined`                                     |
| `atPoint(point)`                   | Every entry with `start <= point <= end`                                                               |
| `overlapping(start, end)`          | Every entry with `entry.start <= end` and `start <= entry.end`; touching endpoints overlap             |
| `entries()`, `[Symbol.iterator]()` | Every entry                                                                                            |
| `clear()`                          | Remove every entry                                                                                     |

Every walk yields entries in ascending `(start, id)` order, so identical intervals come out in the order they were
added. `overlapping` checks its range when it is called, not on the first step. A walk is lazy: stopping early skips the
rest of the work.

| Operation                | `augmented-red-black-tree` | `sorted-array`                                                                    |
| ------------------------ | -------------------------- | --------------------------------------------------------------------------------- |
| build from `n` entries   | O(n log n)                 | O(n log n)                                                                        |
| `add`                    | O(log n)                   | O(1) amortized; a start before the last stored start defers an O(n log n) rebuild |
| `delete`                 | O(log n)                   | O(1) amortized, O(n) for compaction; defers rebuilding prefix maxima              |
| `has`, `get`, `size`     | O(1)                       | O(1)                                                                              |
| `atPoint`, `overlapping` | O(min(n, (k + 1) log n))   | O(log n + m) after any pending rebuild, `k <= m <= n`                             |
| `entries`                | O(n)                       | O(n) after any pending rebuild                                                    |

`k` is the number of entries reported. For `sorted-array`, `m` counts the entries from the first whose running maximum
end reaches the query start to the last that starts at or before the query end: equal to `k` plus the entries in that
span that end too early, which one long interval near the front can stretch to every entry after it.

## Errors

`IntervalIndexInvalidInputError` extends `InvalidInputError` from [`knotkit/errors`](../errors/README.md). Its
`moduleName` is `'knotkit/interval-index'`; the codes appear in `INTERVAL_INDEX_INVALID_INPUT_ERROR_CODES` and
`INTERVAL_INDEX_ERROR_CODES`.

| Code                        | When it is thrown                                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `INVALID_INTERVAL`          | `add`, `overlapping`, or an initial entry receives a `start` that sorts after its `end`; the index is left unchanged    |
| `MODIFIED_DURING_ITERATION` | An iterator advances after an `add`, a successful `delete`, or a `clear` of a nonempty index, made after it was created |

A `delete` of a missing id and a `clear` of an empty index change nothing, so they leave live iterators valid.

## Performance

On an Apple M1 Pro with Bun 1.4.4, over a deterministic manifest of n tables that tile `[0, 1,000,000)` with each table
overlapping its neighbour by a quarter of its width, each figure the mean of 30 samples of 1,000 queries:

| Workload                                   | `augmented-red-black-tree` | `sorted-array` | Linear scan of every fence pair |
| ------------------------------------------ | -------------------------- | -------------- | ------------------------------- |
| `atPoint`, 100 tables                      | 0.45 ms                    | 0.37 ms        | 0.28 ms                         |
| `atPoint`, 1,000 tables                    | 0.48 ms                    | 0.42 ms        | 2.48 ms                         |
| `atPoint`, 10,000 tables                   | 0.72 ms                    | 0.43 ms        | 25.07 ms                        |
| `overlapping` 1% of the key space, 1,000   | 0.98 ms                    | 0.59 ms        | 2.49 ms                         |
| `overlapping` 1% of the key space, 10,000  | 4.15 ms                    | 2.59 ms        | 24.94 ms                        |
| 1,000 rounds of flush, 4 reads, compaction | 4.13 ms                    | 39.53 ms       | —                               |

The mixed row starts from 1,000 tables and, each round, adds one table at a random start, runs four point reads, and
every fourth round deletes the four oldest tables and adds one table spanning them. On a static manifest `sorted-array`
is 1.1 to 1.7 times faster, because a query is two binary searches and a contiguous scan. Once tables arrive and leave
between reads it is about ten times slower, because each read after an out-of-order add sorts the whole array again.
Below about a hundred tables a plain scan wins outright.

Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/interval-index`
to reproduce them. [Benchmark suite](./__tests__/bench/interval-index.bench.ts)

## How it works

`augmented-red-black-tree` is the interval tree of Cormen et al., section 14.3: a red-black tree keyed by `(start, id)`
whose every node also stores the largest `end` in its subtree. An insertion or deletion refreshes that maximum on the
path to the root, and each rotation refreshes the two nodes it moves, so every update stays O(log n). A query walks the
tree in order, skips any subtree whose largest end sorts before the query start, and stops at the first start past the
query end. A map from id to node makes `has` and `get` O(1) and lets `delete` unlink a node without searching for it.

`sorted-array` keeps the entries in one array sorted by `(start, id)` and a parallel array whose i-th key is the largest
`end` among the first i + 1 entries. That running maximum never decreases, so a query binary-searches the first entry
that could reach its start and the last entry that starts at or before its end, then scans between them. An add whose
start sorts at or after the last one appends to both arrays; any other change marks them stale, and the next query
removes deleted entries, sorts after out-of-order additions, and rebuilds the prefix maxima. A deletion that leaves at
least half the entries dead compacts the array immediately. Deleting the last entry releases both arrays.

Unit tests check the tree's invariants after every step of generated insertion and deletion sequences: a black root, no
red node with a red child, one black height on every path, and an exact subtree maximum end at every node. A
`fast-check` command suite drives both layouts against a brute-force map of entries.

### Formal verification

Run `bun run check:structures interval-index`. The [TLA+ model](../../verification/models/IntervalIndex.tla) holds a set
of `(id, start, end, value)` entries, the next id, and the last return value. The
[replay](../../verification/interval-index.mjs) runs both layouts through `add` of `[1, 2]`, `[2, 3]`, `[0, 4]`, and
`[3, 3]`, `delete` of id 0 and of the id the last `add` returned, and `clear`. After every history it checks `size`, the
last return value, `has` and `get` for ids 0 to 4, the full walk in `(start, id)` order, `atPoint` at -1 through 5, and
`overlapping` for eight ranges, including ranges that only touch an endpoint and ranges that miss every entry. Every id
must exceed the one before it, including across `clear`, and a reversed range must throw `INVALID_INTERVAL`. Repeating
an add stores a duplicate interval under a new id.

Seven actions run through depth five: 19,608 histories per layout. In a scratch change, each of these failed: a
`sorted-array` scan that drops entries ending exactly at the query start, after `add(1,2)`; a `sorted-array` that never
re-sorts after an out-of-order add, after `add(1,2)` then `add(0,4)`; and a tree rotation that skips refreshing the
pivot's subtree maximum end, after `add(0,4)` then `add(1,2)` twice.

## References

- Thomas H. Cormen, Charles E. Leiserson, Ronald L. Rivest, and Clifford Stein,
  [Introduction to Algorithms](https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/), chapter 13
  (red-black trees) and section 14.3 (interval trees).
- [RocksDB compaction](https://github.com/facebook/rocksdb/wiki/Compaction), where level-0 files overlap and a
  compaction picks the next-level files that overlap its input key range.

## License

`knotkit/interval-index` is available under the [MIT License](../LICENSE).

# `knotkit/bitset`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/bitset&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fbitset)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/bitset/)

`knotkit/bitset` is a set of unsigned 32-bit ids: exact membership, O(1) cardinality, set algebra, ascending traversal,
and order statistics — the k-th smallest id, how many ids are at or below a value, and which id comes next. Two
container layouts share one `Bitset` contract: `roaringBitset` chunks the id space into 65,536-id containers that each
hold a sorted id array or an 8 KB bitmap, and `denseBitset` keeps one flat bitmap. Because the id domain is closed, a
bitset also hands itself to the platform's set methods: `nativeSet.union(bitset)`, `new Set(bitset)`, and
`nativeSet.isSubsetOf(bitset)` all work without an adapter.

## Install

```bash
npm install knotkit
```

`knotkit/bitset` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

A membership filter over row ids replaces a `Set<number>` with one bit or two bytes per id:

```ts
import { roaringBitset } from 'knotkit/bitset'

const rows = [{ id: 7 }, { id: 4 }, { id: 7 }]
const seen = roaringBitset()
const unique = []

for (const row of rows) {
  if (seen.has(row.id)) {
    continue
  }
  seen.add(row.id)
  unique.push(row)
}

seen.size // 2, exact and O(1)
```

Set algebra is in place and reports how many memberships changed, so a hot loop never allocates a result set:

```ts
import { denseBitset } from 'knotkit/bitset'

const todayIds = [40, 41, 42, 43, 44]
const yesterdayIds = [42, 43, 44, 45]
const today = denseBitset({ items: todayIds })
const yesterday = denseBitset({ items: yesterdayIds })

today.addAll(yesterday) // union: ids added
today.retainAll(yesterday) // intersection: ids deleted
today.deleteAll(yesterday) // difference: ids deleted
today.intersectionSize(yesterday) // |A ∩ B|, allocating nothing
```

Order statistics answer what a hash set cannot:

```ts
import { roaringBitset } from 'knotkit/bitset'

const ids = roaringBitset({ items: [2, 5, 9] })

ids.at(0) // 2, the smallest
ids.at(-1) // 9, the largest
ids.rank(3) // 1, ids at or below 3
ids.ceiling(3) // 5, the next id at or above 3
ids.ceiling(10) // undefined
ids.floor(8) // 5, the previous id at or below 8
ids.floor(1) // undefined
ids.countRange(0, 6) // 2, ids in [0, 6)
```

A range write fills a span in about one store per 32 ids, and `at(rank(id) - 1) === id` holds for every stored id:

```ts
import { denseBitset } from 'knotkit/bitset'

const slots = denseBitset()

slots.addRange(0, 1_000) // 1,000 ids added
slots.deleteRange(500, 600) // 100 ids deleted
```

Because a bitset is an ES set-like, the platform's allocating methods work against it without a copy:

```ts continue
import { roaringBitset } from 'knotkit/bitset'

const cached = roaringBitset({ items: [1, 2, 3] })
const requested = new Set([2, 3, 9])

// A native Set, built from the bitset, without materializing its ids first.
new Set(requested.union(cached)) // Set { 2, 3, 9, 1 }
requested.isSubsetOf(cached) // false
new Set(cached) // Set { 1, 2, 3 }

// And the other way round: a bitset compares against any set-like.
cached.isSubsetOf(requested) // false
cached.intersectionSize(requested) // 2
```

To combine without mutating either side and keep the result a bitset, copy, then apply an in-place verb. A copy of a
bitset is container by container, so this costs what the union costs:

```ts
import { __BITSET_LAYOUTS, roaringBitset } from 'knotkit/bitset'

const a = roaringBitset({ items: [1, 2] })
const b = roaringBitset({ items: [2, 3] })

const union = __BITSET_LAYOUTS[a.kind]({ items: a })
union.addAll(b) // a ∪ b; a and b are untouched
```

### Demo

Compare space for sparse and dense IDs within the same range.

Run `bun run demo:bitset` from the repository root to intersect two sets and select an ID by rank.

![In a fixed 65,536-ID span, Roaring's payload grows from 2 bytes for one ID to the dense bitset's constant 8,192 bytes at 4,096 IDs, where its array becomes a bitmap.](./figures/density-and-storage.png)

The payload model fixes the highest occupied ID at 65,535 and excludes directory entries and headers. Dense pays for the
entire span. Roaring uses two-byte offsets up to 4,096 entries in the container, then uses a bitmap.
[Storage and workload trade-offs](#performance)

## Choose an implementation

Both layouts store the same ids and answer the same calls; they differ in what their storage follows. Pick on two facts
you have: whether you can name the largest id, and how much of that range holds an id.

| Fact you have                                                                             | Layout          |
| ----------------------------------------------------------------------------------------- | --------------- |
| the largest id is unknown, or fewer than one id in 64 of the range you can name holds one | `roaringBitset` |
| the largest id is known, and per-id `has`/`add` traffic dominates the operation mix       | `denseBitset`   |

`roaring` is the recommended default, and it is the first entry in `BITSET_KINDS`: its storage follows the ids you
store, so a set holding one id near `2 ** 32 - 1` costs one container rather than 512 MiB. `dense` is the faster layout
— about 1.7× faster on `has` at half density and about 4.7× at one id in 16, where `roaring` containers sit at the array
crossover, in the benchmark below — and the only layout that pays for the span it is told about, so choose it when the
span is a fact you hold. The default stays `roaring` on that asymmetry: a wrong `roaring` choice costs a constant
factor, a wrong `dense` choice costs the span.

## API

Both factories take the same options record:

```ts
interface BitsetOptions {
  /** Ids to add as if by `add`. A `Bitset` from this package is copied container by container. */
  readonly items?: Iterable<number>
}
```

`roaringBitset(options?)` and `denseBitset(options?)` return a frozen `Bitset`. Every member is a `readonly` arrow
property, so destructuring keeps working.

| Member                         | Returns                                              | `roaring`                   | `dense`                      |
| ------------------------------ | ---------------------------------------------------- | --------------------------- | ---------------------------- |
| `kind`                         | `'roaring' \| 'dense'`                               | —                           | —                            |
| `size`                         | number of stored ids                                 | O(1)                        | O(1)                         |
| `has(id)`                      | boolean                                              | O(log c + log n) / O(log c) | O(1)                         |
| `add(id)`                      | whether the id was absent                            | O(log c + n) / O(log c)     | O(1) amortized               |
| `delete(id)`                   | whether the id was present                           | O(log c + n) / O(log c)     | O(1)                         |
| `addRange(start, end)`         | ids added in `[start, end)`                          | O(chunks in span)           | O((end - start) / 32)        |
| `deleteRange(start, end)`      | ids deleted in `[start, end)`                        | O(chunks in span)           | O((end - start) / 32)        |
| `countRange(start, end)`       | ids stored in `[start, end)`                         | O(log c + chunks in span)   | O((end - start) / 32)        |
| `addAll(ids)`                  | ids added                                            | O(k log k + merges)         | O(k)                         |
| `deleteAll(ids)`               | ids deleted                                          | O(k log k + merges)         | O(k)                         |
| `retainAll(ids)`               | ids deleted                                          | O(c + k log k)              | O(maxId / 32 + k log k)      |
| `equals(other)`                | boolean                                              | O(min c)                    | O(min maxId / 32)            |
| `isSubsetOf(other)`            | boolean                                              | O(min c)                    | O(min maxId / 32)            |
| `isDisjointFrom(other)`        | boolean, stops at the first shared chunk             | O(min c)                    | O(min maxId / 32)            |
| `intersectionSize(other)`      | `\|A ∩ B\|`                                          | O(min c)                    | O(min maxId / 32)            |
| `at(position)`                 | the `position`-th smallest id, negative from the end | O(c), from the nearer end   | O(maxId / 32), nearer end    |
| `rank(id)`                     | ids at or below `id`                                 | O(c), from the nearer end   | O(maxId / 32), nearer end    |
| `ceiling(bound)`               | smallest stored id at or above `bound`               | O(c)                        | O(maxId / 32)                |
| `floor(id)`                    | largest stored id at or below `id`                   | O(log c)                    | O(maxId / 32)                |
| `values()`, `keys()`, `for…of` | ascending ids                                        | O(size), O(1) per step      | O(maxId / 32), O(1) per step |
| `clear()`                      | void                                                 | O(1)                        | O(1)                         |
| `[Symbol.iterator]`            | the same function as `values`                        | —                           | —                            |

`c` is the number of occupied chunks, `n` a container's cardinality, and `k` the length of the operand. A `roaring`
`log c` lookup becomes one indexed read once the bitset holds at least as many ids as its highest chunk key (see How it
works). A generic `addAll`/`deleteAll` operand is sorted, skipped when it already ascends, and applied one merge per
touched chunk, so input order never turns into per-id array shifts. `has` returns `false` for any value that is not an
id — `-1`, `1.5`, `NaN`, `2 ** 32` — and never throws; every other member validates, `delete` included, because a non-id
passed to `delete` is a caller bug no set over this domain could answer with `true`.

An argument is one of three things, and each has one domain:

- an **id**, `0 … 2 ** 32 - 1`, for membership, `rank`, and `floor`;
- a **bound**, `0 … 2 ** 32`, for `ceiling`, `addRange`, `deleteRange`, and `countRange`, so the exclusive top of the
  domain has a legal spelling, `ceiling(id + 1)` resumes a scan without throwing at the last id, and `countRange(0, x)`
  counts the ids below `x` for every `x`, `0` included;
- a **position**, `-size … size - 1`, for `at`.

`isSubsetOf`, `isDisjointFrom`, `equals`, and `intersectionSize` take a `BitsetOperand`: a `Bitset` of either layout, a
native `Set<number>`, or any ES set-like with `size`, `has`, and `keys`. Mixing layouts is the supported case:
`dense.equals(roaring)` compares containers, not ids. Any other set-like is read through its `has`, walking whichever
side is smaller, and its entries that are not ids are ignored.

## Save and restore

`serializeBitset` writes one canonical binary artifact and `deserializeBitset` restores the layout it was written from,
so a `roaring` set decodes as `roaring` and a `dense` set as `dense`. The payload is the Roaring format's no-run layout
— sorted 16-bit chunk keys, a cardinality per chunk, then each chunk as a sorted id run or an 8 KB bitmap — inside a
`knotkit/wire` envelope with a producer version. Serialization lives in the `knotkit/bitset/wire` subpath; the main
entrypoint does not load it.

```ts
import { roaringBitset } from 'knotkit/bitset'
import { deserializeBitset, serializeBitset } from 'knotkit/bitset/wire'

const bytes = serializeBitset(roaringBitset({ items: [7, 2 ** 31] }), { integrity: true })
const restored = deserializeBitset(bytes)

restored.kind // 'roaring'
restored.size // 2
```

The bytes are Knotkit's own framing and are **not** RoaringFormatSpec-compatible: they carry a package header and the
wire envelope, and this release writes no run containers. A portable format pair is recorded as follow-up work rather
than half-shipped.

Serialization is symmetric. A `dense` set whose bitmap would exceed `BITSET_MAX_DECODE_DENSE_BYTES` (64 MiB) throws
`SERIALIZATION_LIMIT_EXCEEDED` on the way out rather than writing bytes its own decoder refuses, and a decoder never
allocates more than the payload implies: a `roaring` artifact holding one far id decodes into one container.

## Errors

Every failure is a `BitsetInvalidInputError` (a caller contract violation) or a `BitsetParseError` (a decode failure),
both carrying `moduleName: 'knotkit/bitset'` and a code from a closed list.

| Code                           | Category      | Means                                                               |
| ------------------------------ | ------------- | ------------------------------------------------------------------- |
| `INVALID_ID`                   | invalid input | a value outside `0 … 2 ** 32 - 1` reached a member that validates   |
| `INVALID_RANGE`                | invalid input | a range write whose start is past its end                           |
| `INVALID_INDEX`                | invalid input | a position `at` cannot read                                         |
| `FOREIGN_BITSET`               | invalid input | `serializeBitset` was given a value this package did not produce    |
| `INVALID_OPERAND`              | invalid input | a comparison operand that is not a set-like                         |
| `MAX_CAPACITY_EXCEEDED`        | invalid input | storage growth passed the package's bound or the runtime refused it |
| `MODIFIED_DURING_ITERATION`    | invalid input | a step of an iterator after its bitset changed                      |
| `SERIALIZATION_LIMIT_EXCEEDED` | invalid input | a `dense` set too large to serialize under the decode budget        |
| `INVALID_PACKAGE_HEADER`       | parse         | the artifact header is the wrong shape or names another producer    |
| `UNKNOWN_KIND`                 | parse         | the artifact names a layout this release does not know              |
| `INVALID_ID_SEQUENCE`          | parse         | chunk keys or container ids that do not strictly increase           |
| `CARDINALITY_MISMATCH`         | parse         | a container whose declared cardinality contradicts its contents     |
| plus wire's shared parse codes | parse         | `INVALID_MAGIC`, `TRUNCATED_PAYLOAD`, `DECODE_BUDGET_EXCEEDED`, …   |

## Performance

Measured on Bun 1.4.0, Apple M1 Pro, macOS, inside the Vitest bench runner over the seeded id sequence
`__tests__/bench/bitset.bench.ts` uses. Each value is the best of three passes after two warm-up passes, with every
input built outside the timed body unless the row says otherwise.

| Workload                                                      | `roaring` | `dense` | Baseline                  |
| ------------------------------------------------------------- | --------- | ------- | ------------------------- |
| add 1,000,000 scattered ids, then 1,000 probes (build timed)  | 144 ms    | 78 ms   | `Set<number>`: 87 ms      |
| ascending iteration, 1,000,000 scattered ids                  | 91 ms     | 47 ms   | `[...set].sort()`: 197 ms |
| `intersectionSize`, two 100,000-id runs                       | 0.01 ms   | 0.46 ms | `Set` loop: 5.0 ms        |
| probe every stored id, 0.01% of a 2^24 universe (1,677 ids)   | 0.17 ms   | 0.10 ms | `Set<number>`: 0.04 ms    |
| probe every stored id, 6.25% of 2^24 (1,048,576 ids)          | 81 ms     | 17 ms   | `Set<number>`: 46 ms      |
| probe every stored id, 50% of 2^24 (8,388,608 ids)            | 227 ms    | 133 ms  | `Set<number>`: 646 ms     |
| `retainAll` of a 10-id array over 2,000,000 ids (build timed) | 276 ms    | 157 ms  | —                         |
| 200 cycles adding, reading, and deleting a far largest id     | 0.19 ms   | 0.15 ms | —                         |

What the numbers say, stated plainly: `dense` is the faster layout per operation at every density measured — about 1.7×
faster than `roaring` on `has` at half density, and about 4.7× at one id in 16, where `roaring` containers sit at the
4,096-id array crossover and a probe is a binary search over up to 4,096 entries — and `roaring` is the memory-safe
layout: it never pays for a span it was not given. Above roughly one id in 16 of a range the two cost the same storage,
because a full chunk is a bitmap of one bit per possible id either way; below that, `roaring` stores two bytes per id
where `dense` still spends the span.

Storage follows the same split. `dense` spends one bit per possible id up to the largest stored id — 125 KB for
`0 … 10^6 - 1`. `roaring` spends two bytes per stored id while a chunk is an array (at most 4,096 ids) and one bit per
possible id once it becomes a bitmap, plus a few bytes of directory per occupied chunk. `Set<number>` costs tens of
bytes per id at both densities.

## How it works

`roaring` splits the id domain into 65,536-id chunks, one per 16-bit key, and keeps a sorted directory of the occupied
keys with a parallel container array:

```text
id  = key * 65,536 + low
key = id >>> 16                       low = id & 0xFFFF

keys      [ 0 | 1 | 7 ]               sorted, binary-searched
container [ A | B | C ]               per key: sorted Uint16Array (≤ 4,096 ids)
                                      or 8 KB Uint32Array bitmap (> 4,096 ids)
slots     [ 0 | 1 | · | · | · | · | · | 2 ]
                                      key → directory index, one 16-bit entry per key
                                      up to the highest occupied key
```

Once a bitset holds at least as many ids as its highest chunk key (and at least 16 chunks), it builds `slots`, a direct
key-to-container table, so `has`, `add`, and `delete` find their container with one indexed read instead of a binary
search whose every step is a mispredicted branch. The table costs two bytes per key up to the highest one, which that
rule keeps no larger than the ids themselves at their most compact; it is dropped again when the set falls to half that
density, so a few far ids never pay for the span.

A container promotes to a bitmap when it passes 4,096 ids and demotes back below 2,048, which keeps a mass deletion from
leaving 8 KB behind for a handful of ids. A union merges two sorted runs and stays an array whenever the result can
still fit the crossover, so copying a sparse `dense` set into `roaring` lands as small arrays rather than 8 KB bitmaps.
Cardinality is kept per container and summed, so `size` never scans. Because a chunk holds at most 65,536 ids, `rank`,
`at`, `ceiling`, and `floor` walk the directory instead of the id range, and `rank` and `at` start from whichever end is
nearer.

`dense` keeps one word run and finds an id by index:

```text
word = id >>> 5                       bit = id & 31
words [ 0b…1010 | 0b0 | 0b…11 ]       one bit per possible id
```

The allocation doubles on growth and keeps its high-water capacity until `clear`; the logical length drops past trailing
zero words, lazily after a single `delete` so the delete itself stays O(1), and follows the largest id currently stored.
A largest id that comes and goes therefore reuses the same buffer instead of reallocating the span. `addRange` writes
whole words with a masked head and tail, which is 32 ids per store.

Both layouts speak one chunk model, `ChunkSource`: cross-layout algebra, the factory copy path
(`denseBitset({ items: roaring })`), and the serializer all walk chunks, so `dense.equals(roaring)` compares containers
rather than ids. Iteration is fail-fast in both: any mutation bumps a counter that the iterator reads when it is
created, and an unfinished iterator throws `MODIFIED_DURING_ITERATION` on its next step, including the step that would
report the end, instead of skipping or repeating ids.

## References

- [Better bitmap performance with Roaring bitmaps](https://arxiv.org/abs/1402.6407) and
  [Consistently faster and smaller compressed bitmaps with Roaring](https://arxiv.org/abs/1603.06549) — the container
  model and the 4,096-id crossover this package uses.
- [`roaring-rs`](https://github.com/RoaringBitmap/roaring-rs) — the Rust implementation whose `rank`/`select` and
  `*_len` query family this contract follows.
- [`fixedbitset`](https://docs.rs/fixedbitset) and Zig's
  [`std.bit_set`](https://github.com/ziglang/zig/blob/master/lib/std/bit_set.zig) — the in-place and allocating algebra
  conventions this package declines to copy, and why the tree spells them `addAll`/`retainAll`/`deleteAll`.
- [ES2025 set methods](https://tc39.es/proposal-set-methods/) — the `size`/`has`/`keys` set-like contract a `Bitset`
  satisfies.

## License

MIT © Alberto Schiabel. See [LICENSE](../LICENSE).

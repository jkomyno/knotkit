# `@knotkit/bitset`

[![npm version](https://img.shields.io/npm/v/@knotkit/bitset?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/bitset)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/bitset?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fbitset)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fbitset&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fbitset)

`@knotkit/bitset` is a set of unsigned 32-bit ids: exact membership, O(1) cardinality, set algebra, ascending traversal,
and order statistics — the k-th smallest id, how many ids are at or below a value, and which id comes next. Two
container layouts share one `Bitset` contract: `roaringBitset` chunks the id space into 65,536-id containers that each
hold a sorted id array or an 8 KB bitmap, and `denseBitset` keeps one flat bitmap. Because the id domain is closed, a
bitset also hands itself to the platform's set methods: `nativeSet.union(bitset)`, `new Set(bitset)`, and
`nativeSet.isSubsetOf(bitset)` all work without an adapter.

## Install

```bash
npm install @knotkit/bitset
```

`@knotkit/bitset` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

A membership filter over row ids replaces a `Set<number>` with one bit or two bytes per id:

```ts
import { roaringBitset } from '@knotkit/bitset'

const seen = roaringBitset()

for (const row of rows) {
  if (seen.has(row.id)) continue
  seen.add(row.id)
  consume(row)
}

seen.size // exact, O(1)
```

Set algebra is in place and reports how many memberships changed, so a hot loop never allocates a result set:

```ts
import { denseBitset } from '@knotkit/bitset'

const today = denseBitset({ items: todayIds })
const yesterday = denseBitset({ items: yesterdayIds })

today.addAll(yesterday) // union: ids added
today.retainAll(yesterday) // intersection: ids deleted
today.deleteAll(yesterday) // difference: ids deleted
today.intersectionSize(yesterday) // |A ∩ B|, allocating nothing
```

Order statistics answer what a hash set cannot:

```ts
import { roaringBitset } from '@knotkit/bitset'

const ids = roaringBitset({ items: [2, 5, 9] })

ids.at(0) // 2, the smallest
ids.at(-1) // 9, the largest
ids.rank(3) // 1, ids at or below 3
ids.ceiling(3) // 5, the next id at or above 3
ids.ceiling(10) // undefined
```

A range write fills a span in about one store per 32 ids, and `at(rank(id) - 1) === id` holds for every stored id:

```ts
import { denseBitset } from '@knotkit/bitset'

const slots = denseBitset()

slots.addRange(0, 1_000) // 1,000 ids added
slots.deleteRange(500, 600) // 100 ids deleted
```

Because a bitset is an ES set-like, the platform's allocating methods work against it without a copy:

```ts
import { roaringBitset } from '@knotkit/bitset'

const cached = roaringBitset({ items: [1, 2, 3] })
const requested = new Set([2, 3, 9])

// A native Set, built from the bitset, without materializing its ids first.
new Set(requested.union(cached)) // Set { 2, 3, 9, 1 }
requested.isSubsetOf(cached) // false
new Set(cached) // Set { 1, 2, 3 }
```

## Choose an implementation

Both layouts store the same ids and answer the same calls; they differ in what their storage follows. Pick on two facts
you have: whether you can name the largest id, and how much of that range holds an id.

| Fact you have                                                                             | Layout          |
| ----------------------------------------------------------------------------------------- | --------------- |
| the largest id is unknown, or fewer than one id in 64 of the range you can name holds one | `roaringBitset` |
| the largest id is known, and per-id `has`/`add` traffic dominates the operation mix       | `denseBitset`   |

`roaring` is the recommended default, and it is the first entry in `BITSET_KINDS`: its storage follows the ids you
store, so a set holding one id near `2 ** 32 - 1` costs one container rather than 512 MiB. `dense` is the faster layout
— measured about 4.6× faster on `has` at half density in the benchmark below — and the only layout that pays for the
span it is told about, so choose it when the span is a fact you hold.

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
| `addAll(ids)`                  | ids added                                            | O(k) amortized              | O(k)                         |
| `deleteAll(ids)`               | ids deleted                                          | O(k) amortized              | O(k)                         |
| `retainAll(ids)`               | ids deleted                                          | O(c + k)                    | O(maxId / 32 + k)            |
| `equals(other)`                | boolean                                              | O(min c)                    | O(min maxId / 32)            |
| `isSubsetOf(other)`            | boolean                                              | O(min c)                    | O(min maxId / 32)            |
| `isDisjointFrom(other)`        | boolean, stops at the first shared chunk             | O(min c)                    | O(min maxId / 32)            |
| `intersectionSize(other)`      | `\|A ∩ B\|`                                          | O(min c)                    | O(min maxId / 32)            |
| `at(position)`                 | the `position`-th smallest id, negative from the end | O(c)                        | O(maxId / 32)                |
| `rank(id)`                     | ids at or below `id`                                 | O(c)                        | O(maxId / 32)                |
| `ceiling(bound)`               | smallest stored id at or above `bound`               | O(c)                        | O(maxId / 32)                |
| `values()`, `keys()`, `for…of` | ascending ids                                        | O(size), O(1) per step      | O(maxId / 32), O(1) per step |
| `clear()`                      | void                                                 | O(1)                        | O(1)                         |
| `[Symbol.iterator]`            | the same function as `values`                        | —                           | —                            |

`c` is the number of occupied chunks, `n` a container's cardinality, and `k` the length of the operand. `has` returns
`false` for any value that is not an id — `-1`, `1.5`, `NaN`, `2 ** 32` — and never throws; every other member
validates.

An argument is one of three things, and each has one domain:

- an **id**, `0 … 2 ** 32 - 1`, for membership, `addRange` targets, and `rank`;
- a **bound**, `0 … 2 ** 32`, for `ceiling`, `addRange`, and `deleteRange`, so the exclusive top of the domain has a
  legal spelling and `ceiling(id + 1)` resumes a scan without throwing at the last id;
- a **position**, `-size … size - 1`, for `at`.

`isSubsetOf`, `isDisjointFrom`, `equals`, and `intersectionSize` take a `Bitset` of either layout, and mixing layouts is
the supported case: `dense.equals(roaring)` compares containers, not ids.

## Save and restore

`serializeBitset` writes one canonical binary artifact and `deserializeBitset` restores the layout it was written from,
so a `roaring` set decodes as `roaring` and a `dense` set as `dense`. The payload is the Roaring format's no-run layout
— sorted 16-bit chunk keys, a cardinality per chunk, then each chunk as a sorted id run or an 8 KB bitmap — inside a
`@knotkit/wire` envelope with a producer version.

```ts
import { deserializeBitset, roaringBitset, serializeBitset } from '@knotkit/bitset'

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
both carrying `packageName: '@knotkit/bitset'` and a code from a closed list.

| Code                           | Category      | Means                                                               |
| ------------------------------ | ------------- | ------------------------------------------------------------------- |
| `INVALID_ID`                   | invalid input | a value outside `0 … 2 ** 32 - 1` reached a member that validates   |
| `INVALID_RANGE`                | invalid input | a range write whose start is past its end                           |
| `INVALID_INDEX`                | invalid input | a position `at` cannot read                                         |
| `FOREIGN_BITSET`               | invalid input | an operand this package did not produce                             |
| `MAX_CAPACITY_EXCEEDED`        | invalid input | storage growth passed the package's bound or the runtime refused it |
| `MODIFIED_DURING_ITERATION`    | invalid input | a step of an iterator after its bitset changed                      |
| `SERIALIZATION_LIMIT_EXCEEDED` | invalid input | a `dense` set too large to serialize under the decode budget        |
| `INVALID_PACKAGE_HEADER`       | parse         | the artifact header is the wrong shape or names another producer    |
| `UNKNOWN_KIND`                 | parse         | the artifact names a layout this release does not know              |
| `INVALID_ID_SEQUENCE`          | parse         | chunk keys or container ids that do not strictly increase           |
| `CARDINALITY_MISMATCH`         | parse         | a container whose declared cardinality contradicts its contents     |
| plus wire's shared parse codes | parse         | `INVALID_MAGIC`, `TRUNCATED_PAYLOAD`, `DECODE_BUDGET_EXCEEDED`, …   |

## Performance

Measured on Bun 1.4.0, Apple M4 Max, macOS 25.2, over the workloads `__tests__/bench/bitset.bench.ts` builds from its
fixed seeded sequence. Every row is one pass over the stated size, best of three, with the inputs built outside the
timed body.

| Workload                                          | `roaring` | `dense` | Baseline                  |
| ------------------------------------------------- | --------- | ------- | ------------------------- |
| add + probe, 1,000,000 scattered ids              | 162 ms    | 48 ms   | `Set<number>`: 114 ms     |
| ascending iteration, 1,000,000 scattered ids      | 19.0 ms   | 17.1 ms | `[...set].sort()`: 147 ms |
| `intersectionSize`, two 100,000-id sets           | 0.10 ms   | 0.09 ms | `Set` loop: 1.13 ms       |
| probe at 0.01% of a 2^24 universe (1,677 ids)     | 0.18 ms   | 0.04 ms | `Set<number>`: 0.05 ms    |
| probe at 6.25% of a 2^24 universe (1,048,576 ids) | 130 ms    | 18 ms   | `Set<number>`: 50 ms      |
| probe at 50% of a 2^24 universe (8,388,608 ids)   | 599 ms    | 130 ms  | `Set<number>`: 535 ms     |

What the numbers say, stated plainly: `dense` is the faster layout per operation at every density measured (about 4.6×
faster than `roaring` on `has` at half density), and `roaring` is the memory-safe layout — it never pays for a span it
was not given. Above roughly one id in 16 of a range the two cost the same storage, because a full chunk is a bitmap of
one bit per possible id either way; below that, `roaring` stores two bytes per id where `dense` still spends the span.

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
```

A container promotes to a bitmap when it passes 4,096 ids and demotes back below 2,048, which keeps a mass deletion from
leaving 8 KB behind for a handful of ids. Cardinality is kept per container and summed, so `size` never scans. Because a
chunk holds at most 65,536 ids, `rank`, `at`, and `ceiling` walk the directory instead of the id range.

`dense` keeps one word run and finds an id by index:

```text
word = id >>> 5                       bit = id & 31
words [ 0b…1010 | 0b0 | 0b…11 ]       one bit per possible id
```

Storage doubles on growth and trims trailing zero words on deletion, so its length follows the largest id currently
stored. `addRange` writes whole words with a masked head and tail, which is 32 ids per store.

Both layouts speak one chunk model, `ChunkSource`: cross-layout algebra, the factory copy path
(`denseBitset({ items: roaring })`), and the serializer all walk chunks, so `dense.equals(roaring)` compares containers
rather than ids. Iteration is fail-fast in both: any mutation bumps a counter, and an unfinished iterator throws
`MODIFIED_DURING_ITERATION` on its next step instead of skipping or repeating ids.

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

MIT © Alberto Schiabel. See [LICENSE](./LICENSE).

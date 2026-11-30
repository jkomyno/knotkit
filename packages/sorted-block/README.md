# `knotkit/sorted-block`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/sorted-block&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fsorted-block)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/sorted-block/)

`knotkit/sorted-block` packs byte-keyed entries, given in ascending key order, into one immutable `Uint8Array`. Keys are
prefix-compressed against their predecessor, with a full key stored every few entries as a restart point, so a block of
keys that share long prefixes takes far fewer bytes than an array of pairs and still answers point reads, seeks, and
range scans without being decoded.

The layout is the data and index block of LevelDB, RocksDB, and SlateDB sorted string tables. It sits under a sorted run
written once and read many times: an SSTable, a sorted spill file, a snapshot of an index, or a range-partitioned shard.
Keys compare by `compareBytes` from [`knotkit/key-encoding`](../key-encoding/README.md), which also builds byte keys
from numbers, strings, and tuples.

## Install

```bash
npm install knotkit
```

`knotkit/sorted-block` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { encodeKeyTuple } from 'knotkit/key-encoding'
import { restartPointSortedBlock } from 'knotkit/sorted-block'

const encoder = new TextEncoder()
const key = (user: string, version: bigint): Uint8Array =>
  encodeKeyTuple([
    { kind: 'string', value: user },
    { kind: 'uint64', value: version, direction: 'descending' },
  ])

// Entries must already ascend under compareBytes: here, each user's newest version first.
const block = restartPointSortedBlock(
  [
    [key('ada', 2n), encoder.encode('engineer')],
    [key('ada', 1n), encoder.encode('student')],
    [key('grace', 1n), encoder.encode('admiral')],
  ],
  { restartInterval: 16 },
)

block.size // 3
block.get(key('ada', 1n)) // the bytes of 'student'
block.has(key('ada', 3n)) // false

// A user's key prefix sorts before every one of its versions, so the ceiling is the newest one.
const ada = encodeKeyTuple([{ kind: 'string', value: 'ada' }])
const [, latest] = block.ceiling(ada) ?? []
new TextDecoder().decode(latest) // 'engineer'

// Every entry from user 'ada' up to, not including, user 'grace'.
const grace = encodeKeyTuple([{ kind: 'string', value: 'grace' }])
const versions = [...block.entries(ada, grace)].length // 2
```

A block copies every byte it is given, and every read returns fresh copies, so neither the caller's arrays nor the
arrays a read returns can change the block.

### Merge overlapping blocks

Pass the newest block first so its entry wins ties. `mergeSorted` keeps equal keys adjacent in source order. Yield the
first entry for each key to give the new block strictly ascending keys.

```ts
import { compareBytes } from 'knotkit/key-encoding'
import { restartPointSortedBlock, type SortedBlockEntry } from 'knotkit/sorted-block'
import { mergeSorted } from 'knotkit/sorted-merge'

const key = Uint8Array.of(1)
const newest = restartPointSortedBlock([[key, Uint8Array.of(20)]])
const oldest = restartPointSortedBlock([[key, Uint8Array.of(10)]])

function* firstPerKey(entries: Iterable<SortedBlockEntry>) {
  let previous: Uint8Array | undefined
  for (const entry of entries) {
    if (previous === undefined || compareBytes(previous, entry[0]) !== 0) {
      previous = entry[0]
      yield entry
    }
  }
}

const merged = mergeSorted<SortedBlockEntry>((a, b) => compareBytes(a[0], b[0]), [newest, oldest])
const compacted = restartPointSortedBlock(firstPerKey(merged))
compacted.get(key) // Uint8Array [20]
```

## Choose an implementation

| Situation                                                                   | Choose                    |
| --------------------------------------------------------------------------- | ------------------------- |
| Entries are known up front, already sorted by bytes, and only read          | `restartPointSortedBlock` |
| Keys change after the structure is built, or rank queries are needed        | `knotkit/ordered-map`     |
| Only exact-key lookups are needed, with no seek or range scan               | A plain `Map`             |
| Several sorted runs need to become one ordered stream before building a run | `knotkit/sorted-merge`    |

`restartInterval` is the one knob. A restart point stores its key whole and adds 4 bytes to the restart table, so a
smaller interval spends bytes and a larger one decodes more entries per read. On 10,000 23-byte keys with 32-byte values
(550,000 bytes raw), the block takes 620,008 bytes at interval 1, 385,963 at 16, and 374,839 at 64. The default, 16, is
LevelDB's.

`SORTED_BLOCK_KINDS` lists every `kind` this package ships, and `__SORTED_BLOCK_LAYOUTS` maps each to its factory, so a
sweep covers a layout added later without an edit:

```ts
import { SORTED_BLOCK_KINDS, __SORTED_BLOCK_LAYOUTS } from 'knotkit/sorted-block'
import { layoutRows } from 'knotkit/testing'

for (const [kind, create] of layoutRows(SORTED_BLOCK_KINDS, __SORTED_BLOCK_LAYOUTS)) {
  console.log(kind, create([[Uint8Array.of(1), Uint8Array.of(2)]]).byteLength)
}
```

## API

`restartPointSortedBlock(entries, options?)` returns a `SortedBlock`. `entries` is an iterable of `[key, value]` pairs
of `Uint8Array`, in strictly ascending `compareBytes` key order; `options.restartInterval` is a positive safe integer,
`16` when omitted.

| Member                | Description                                                                  | Complexity                    |
| --------------------- | ---------------------------------------------------------------------------- | ----------------------------- |
| `kind`                | `'restart-point'`, the layout                                                | O(1)                          |
| `size`                | Number of entries                                                            | O(1)                          |
| `byteLength`          | Bytes of the block payload: entries, restart table, and trailer              | O(1)                          |
| `firstKey`, `lastKey` | A copy of the smallest or largest key, or `undefined` when empty             | O(k)                          |
| `get(key)`            | A copy of the value under `key`, or `undefined`                              | O(k log(n / r) + r k + v)     |
| `has(key)`            | Whether the block holds `key`                                                | O(k log(n / r) + r k)         |
| `ceiling(key)`        | A copy of the first entry whose key is at or above `key`, or `undefined`     | O(k log(n / r) + r k + v)     |
| `entries()`           | Every entry in ascending key order; also `[Symbol.iterator]`                 | O(k + v) per entry            |
| `entries(start)`      | Entries with keys in `[start, +∞)`                                           | seek, then O(k + v) per entry |
| `entries(start, end)` | Entries with keys in `[start, end)`; `end` before `start` is `INVALID_RANGE` | seek, then O(k + v) per entry |

`n` is the entry count, `r` the restart interval, `k` bounds the key lengths, and `v` counts the value bytes copied for
a result (zero for a miss). A read binary-searches the restart keys in place and decodes at most `r` entries forward.
Bounds are checked when `entries` is called, not on the first step. A block never changes, so its iterators never
observe a modification.

## Save and restore

`serializeSortedBlock` writes the block payload unchanged inside a
[`knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope) with a producer
version, and `deserializeSortedBlock` validates and restores it, both in O(byte length). They live in the
`knotkit/sorted-block/wire` subpath. Pass `{ integrity: true }` to append a CRC-32 section.

```ts
import { restartPointSortedBlock } from 'knotkit/sorted-block'
import { deserializeSortedBlock, serializeSortedBlock } from 'knotkit/sorted-block/wire'

const block = restartPointSortedBlock([[Uint8Array.of(1), Uint8Array.of(42)]])
const bytes = serializeSortedBlock(block, { integrity: true })
const restored = deserializeSortedBlock(bytes)
// restored.get(Uint8Array.of(1)) is Uint8Array [42]
```

The decoder checks the whole payload before it returns a block: the trailer and restart-table geometry, restart offsets
that start at 0, strictly ascend, and land on entry boundaries, canonical uint32 varints, a zero shared prefix at every
restart point and none longer than the previous key, strictly ascending rebuilt keys, and an entry count equal to the
trailer's. A payload that breaks any of them fails with `CORRUPT_BLOCK_PAYLOAD`, so a restored block answers every read
the way the block that was saved did.

## Errors

`SortedBlockInvalidInputError` extends `InvalidInputError` and `SortedBlockParseError` extends `ParseError`, both from
[`knotkit/errors`](../errors/README.md). Their `moduleName` is `'knotkit/sorted-block'`; the codes appear in
`SORTED_BLOCK_INVALID_INPUT_ERROR_CODES`, `SORTED_BLOCK_PARSE_ERROR_CODES`, and `SORTED_BLOCK_ERROR_CODES`.

| Code                                                                                                                                                                                                                                                                                           | Class                          | When it is thrown                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `INVALID_RESTART_INTERVAL`                                                                                                                                                                                                                                                                     | `SortedBlockInvalidInputError` | `restartInterval` is not a positive safe integer                                                     |
| `INVALID_ENTRY`                                                                                                                                                                                                                                                                                | `SortedBlockInvalidInputError` | `entries` is not iterable, or an entry is not a `[Uint8Array, Uint8Array]` pair                      |
| `INVALID_KEY`                                                                                                                                                                                                                                                                                  | `SortedBlockInvalidInputError` | A read or a range bound receives a key that is not a `Uint8Array`                                    |
| `UNSORTED_KEY` / `DUPLICATE_KEY`                                                                                                                                                                                                                                                               | `SortedBlockInvalidInputError` | A key sorts before, or equals, the key before it                                                     |
| `INVALID_RANGE`                                                                                                                                                                                                                                                                                | `SortedBlockInvalidInputError` | `entries(start, end)` receives an `end` that sorts before `start`                                    |
| `MAX_CAPACITY_EXCEEDED`                                                                                                                                                                                                                                                                        | `SortedBlockInvalidInputError` | The entries pass 2^32 - 1 bytes or entries, or the runtime refuses the allocation                    |
| `FOREIGN_SORTED_BLOCK`                                                                                                                                                                                                                                                                         | `SortedBlockInvalidInputError` | `serializeSortedBlock` receives an object this package did not build                                 |
| `INVALID_PACKAGE_HEADER` / `UNKNOWN_KIND`                                                                                                                                                                                                                                                      | `SortedBlockParseError`        | The artifact header is not eight bytes with a zero reserved byte, or names a kind this release lacks |
| `CORRUPT_BLOCK_PAYLOAD`                                                                                                                                                                                                                                                                        | `SortedBlockParseError`        | The block payload breaks a rule the decoder checks                                                   |
| `INVALID_MAGIC` / `UNSUPPORTED_ENVELOPE_VERSION` / `UNSUPPORTED_PAYLOAD_VERSION` / `INVALID_SECTION_GEOMETRY` / `NONZERO_PADDING` / `MISALIGNED_SECTION` / `TRUNCATED_PAYLOAD` / `INVALID_CODEC_RESULT` / `DECODE_BUDGET_EXCEEDED` / `UNSTABLE_BUFFER` / `WRONG_FORMAT` / `INTEGRITY_MISMATCH` | `SortedBlockParseError`        | The `knotkit/wire` envelope rejects the bytes                                                        |

## Performance

On an Apple M1 Pro with Bun 1.4.4, over 10,000 SSTable-shaped rows (1,000 users with ten versions each, 23-byte
`(string, uint64 descending)` keys, and 32-byte values), each figure the mean of 50 samples:

| Workload                                | `r = 1` | `r = 16` | `r = 64` | Sorted array of pairs       |
| --------------------------------------- | ------- | -------- | -------- | --------------------------- |
| Build from 10,000 entries               | 2.50 ms | 3.06 ms  | 3.15 ms  | 1.19 ms (copy)              |
| 1,000 `get` probes, half of them misses | 1.66 ms | 1.38 ms  | 1.79 ms  | 1.35 ms (binary search)     |
| Full scan of 10,000 entries             | 1.93 ms | 1.84 ms  | 1.85 ms  | 0.93 ms (copy each pair)    |
| Bytes held                              | 620,008 | 385,963  | 374,839  | 550,000 key and value bytes |

At the default interval, a point read costs about the same as binary search over an array of pairs while the block holds
30% fewer bytes than the keys and values alone, before counting the array's per-pair objects. A scan costs about twice
the array's and a build two to three times, because every entry is decoded or encoded and every read copies the bytes it
returns.

Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/sorted-block` to
reproduce them. [Benchmark suite](./__tests__/bench/sorted-block.bench.ts)

## How it works

```text
entries        per entry: varint shared | varint unshared | varint valueLength | unshared key bytes | value bytes
restart table  uint32 offset of each restart entry into the entries section, strictly ascending, first 0
trailer        uint32 restartCount | uint32 entryCount
```

Each entry stores only the key bytes it does not share with the previous key, and how many it shares. Every
`restartInterval`-th entry is a restart point whose shared count is 0, so its key is stored whole and the restart table
points at it. A read binary-searches the restart keys, which it compares in place without decoding anything, to find the
last restart point at or below the target, then walks forward, rebuilding each key from its predecessor, until it
reaches a key at or above the target. A range scan seeks the same way and keeps walking. Integers are little-endian and
varints are unsigned LEB128.

### Formal verification

Run `bun run check:structures sorted-block`. The [TLA+ model](../../verification/models/SortedBlock.tla) orders byte
keys itself, lexicographically with a proper prefix first, and holds the block as the distinct keys a history chose. The
[replay](../../verification/sorted-block.mjs) builds a block from those keys sorted by its own comparator and checks
`size`, `firstKey`, `lastKey`, the full walk, and `get`, `has`, `ceiling`, and `entries(start)` at twelve probes: every
stored key, and misses before the first key, between keys sharing a prefix, and past the last key. It checks
`entries(start, end)` for all 144 probe pairs, where a reversed pair must throw `INVALID_RANGE`. Building from the
history as given must succeed only when its keys strictly ascend, and otherwise report `DUPLICATE_KEY` or `UNSORTED_KEY`
for the first adjacent pair that does not.

Six keys, including the empty key, `[1]`, `[1, 1]`, `[1, 2]`, and `[1, 2, 0]`, run through depth four at
`restartInterval` 1, 2, and 3: 1,555 histories each, 4,665 in all.

In a scratch change, each of these failed: a seek that stops only past the target, after `[1, 2]`, and
prefix-compressing restart keys, after `[1, 2]` then `[1, 2, 0]` at interval 1. Binary-searching for the last restart
strictly below the target passed, as it should: the forward walk from an earlier restart reaches the same entry.

## References

- [LevelDB table format](https://github.com/google/leveldb/blob/main/doc/table_format.md), the block layout with restart
  points this package implements.
- [RocksDB block-based table format](https://github.com/facebook/rocksdb/wiki/Rocksdb-BlockBasedTable-Format), the same
  data block in a production LSM tree.

## License

`knotkit/sorted-block` is available under the [MIT License](../LICENSE).

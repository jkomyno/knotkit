# `knotkit/snapshot-set`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/snapshot-set&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fsnapshot-set)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/snapshot-set/)

`knotkit/snapshot-set` is a mutable set whose snapshots stay readable for the lifetime of the structure. Take a
snapshot, keep mutating, and every `hasAt`/`valuesAt` query against that snapshot's id keeps answering exactly as it did
the moment `createSnapshot()` returned.

That question — "was this value present at that moment?" — sits under MVCC reads, undo stacks, time-travel debugging,
and audit trails over membership. Snapshots copy nothing: each value keeps a version history of its toggles, so
`createSnapshot()` is O(1) and memory grows with mutations rather than with snapshots.

## Install

```bash
npm install knotkit
```

`knotkit/snapshot-set` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { snapshotSet } from 'knotkit/snapshot-set'

const set = snapshotSet(['a'])

const s1 = set.createSnapshot()
set.delete('a')

set.has('a') // false
set.hasAt(s1, 'a') // true — the snapshot is unaffected by the later delete
```

`add` and `delete` report whether they changed membership, and iteration keeps first-registration order even after a
delete-then-re-add:

```ts continue
const s = snapshotSet<string>()

s.add('a') // true
s.add('a') // false, already present
s.add('b')
s.add('c')
s.delete('b') // true
s.delete('z') // false, never present
s.add('b')
;[...s.values()] // ['a', 'b', 'c'] — 'b' keeps its original position
```

A plain `Set` would yield `['a', 'c', 'b']` here. `knotkit/snapshot-set` diverges because a snapshot's iteration order
must never change after it is taken.

### Demo

Compare how much each checkpoint writes when the live set changes by only a few keys.

Run `bun run demo:snapshot-set` from the repository root to replay twelve checkpoints.

![For a 128-member set, the version chain writes two records per exchanged member and matches the 128 records of a full copy only when 64 members change between checkpoints.](./figures/snapshot-work.png)

This work model counts membership records after initialization. Each checkpoint exchanges a fixed number of keys, from
one to all 128. A full copy writes 128 memberships each time. The version chain records one toggle for each delete and
each add, so it writes less until half the set changes between checkpoints.
[Snapshot and historical read trade-offs](#performance)

## API

`snapshotSet<T>(values?)` returns a `SnapshotSet<T>`, optionally pre-populated from an iterable in iteration order. A
duplicate in the iterable is a silent no-op. Values are compared with `SameValueZero`, the way `Map` and `Set` compare
keys: objects match by reference, `NaN` matches itself, and `0` matches `-0`.

| Member             | Description                                                           | Complexity                |
| ------------------ | --------------------------------------------------------------------- | ------------------------- |
| `kind`             | Storage layout, `'version-chain'`                                     | O(1)                      |
| `size`             | Number of values currently present                                    | O(1)                      |
| `has(value)`       | Whether the value is currently present                                | O(1) average              |
| `add(value)`       | Inserts a value. Returns `true` when it was not already present       | O(1) amortized            |
| `delete(value)`    | Deletes a value. Returns `true` when it was present                   | O(1) average              |
| `values()`         | Iterates present values in first-registration order                   | O(1) per step, O(n) total |
| `createSnapshot()` | Mints a strictly increasing id denoting the current state             | O(1)                      |
| `hasAt(id, value)` | Whether the value was present at that snapshot                        | O(log h)                  |
| `valuesAt(id)`     | Iterates values present at that snapshot, in first-registration order | O(r log h)                |

`n` is the current size, `h` is the number of times a given value has toggled, and `r` is the number of values
registered at or before the queried snapshot.

`hasAt` and `valuesAt` throw `SnapshotSetInvalidInputError` with `SNAPSHOT_ID_NOT_MINTED` when `id` was never returned
by `createSnapshot()` — including a version number the structure passed through internally but never handed out. Two
`createSnapshot()` calls with nothing mutated between them return different ids that answer identically for every value.

`valuesAt(id)` costs O(r log h) where `r` counts every value registered at or before that snapshot, not the number the
result contains. A value removed long before the snapshot still counts toward `r`, so on a long-lived set that has
registered many distinct values, an old snapshot's `valuesAt` pays for all of them even if the snapshot was nearly
empty.

`values()` and `valuesAt(id)` cover the state at the moment they were called; mutating the set while iterating does not
extend or truncate the walk. All operations mutate in place. Do not share one instance across threads.

`SNAPSHOT_SET_KINDS` lists every `kind` this package ships and `__SNAPSHOT_SET_LAYOUTS` maps each kind to its factory;
only `'version-chain'` exists today.

## Save and restore

Serialization lives in the `knotkit/snapshot-set/wire` subpath, whose JSON deserializer parses with
[zod/mini](https://zod.dev/packages/mini); the main entrypoint does not load it.

The unsuffixed pair uses binary: `serializeSnapshotSet` returns a `Uint8Array` and `deserializeSnapshotSet` validates
and restores it. Structural work is O(k + m + s) in registered values `k`, effective mutations `m`, and minted snapshots
`s`, plus the cost of encoding or decoding the values and processing their bytes. The `Json` pair —
`serializeSnapshotSetJson` and `deserializeSnapshotSetJson` — produces and accepts the inspectable plain-object
projection, typed as `SerializedSnapshotSet<T>`. Both capture every registered value, including currently absent ones,
each value's toggle history, and every minted snapshot id, so a round trip preserves `kind`, `size`, `values()` order,
and every `hasAt`/`valuesAt` answer for every id minted before serialization.

```ts
import { snapshotSet } from 'knotkit/snapshot-set'
import {
  deserializeSnapshotSet,
  deserializeSnapshotSetJson,
  serializeSnapshotSet,
  serializeSnapshotSetJson,
} from 'knotkit/snapshot-set/wire'
import { stringCodec } from 'knotkit/wire'

const set = snapshotSet(['a', 'b'])
const s1 = set.createSnapshot()
set.delete('a')

const binary = serializeSnapshotSet(set, stringCodec, { integrity: true })
const restored = deserializeSnapshotSet(binary, { codec: stringCodec })
restored.hasAt(s1, 'a') // true — the id survives the round trip

const json = serializeSnapshotSetJson(set)
// { schemaVersion: 1, kind: 'version-chain', values: ['a', 'b'], history: [[1, 4], [2]], snapshots: [3], version: 4 }
const decoded: unknown = JSON.parse(JSON.stringify(json))
const restoredJson = deserializeSnapshotSetJson(decoded, {
  isValue: (value): value is string => typeof value === 'string',
})
```

Binary uses the [`knotkit/wire` envelope](https://github.com/jkomyno/knotkit/tree/main/packages/wire#binary-envelope)
and requires an `ElementCodec<T>` on serialize and the matching codec on restore (`SerializeSnapshotSetOptions`,
`DeserializeSnapshotSetOptions`, and `DeserializeSnapshotSetJsonOptions` type the option bags); `{ integrity: true }`
adds an optional CRC-32 section. A caller-supplied codec must be injective under `SameValueZero`: if distinct values
encode to the same bytes, the round-trip contract does not hold. Decoding is capped by `SNAPSHOT_SET_MAX_DECODE_VALUES`,
`SNAPSHOT_SET_MAX_DECODE_TOGGLES`, and `SNAPSHOT_SET_MAX_DECODE_SNAPSHOTS`, and binary artifacts carry
`KNOTKIT_PACKAGE_VERSION` as producer provenance. Treat data decoded from JSON as `unknown` and pass `isValue` to
validate every value; `NaN`, `-0`, and `bigint` values do not survive JSON text. Serialization is faithful, not
canonical: two sets with identical observable behavior can serialize differently if they took different mutation paths,
because collapsing history would renumber versions and invalidate ids a caller holds.

## Errors

`knotkit/snapshot-set` throws `SnapshotSetInvalidInputError` for a caller misusing the live API or the serializers and
`SnapshotSetParseError` for either deserializer rejecting malformed state, both from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit). Each carries `moduleName`, a category `_tag`, and a `code`
from `SNAPSHOT_SET_INVALID_INPUT_ERROR_CODES` or `SNAPSHOT_SET_PARSE_ERROR_CODES`; `SNAPSHOT_SET_ERROR_CODES` and
`SnapshotSetErrorCode` combine the two.

```ts
import { isInvalidInputError } from 'knotkit/errors'
import { snapshotSet } from 'knotkit/snapshot-set'

const set = snapshotSet(['a'])

try {
  set.hasAt(999, 'a')
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/snapshot-set') {
    error.code // 'SNAPSHOT_ID_NOT_MINTED'
  }
}
```

| Class                          | Code                                                                           | Thrown when                                                              |
| ------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `SnapshotSetInvalidInputError` | `SNAPSHOT_ID_NOT_MINTED`                                                       | `hasAt` or `valuesAt` receives an id `createSnapshot()` never returned   |
| `SnapshotSetInvalidInputError` | `FOREIGN_SNAPSHOT_SET`                                                         | A serializer receives a set this package did not produce                 |
| `SnapshotSetInvalidInputError` | `MISSING_ELEMENT_CODEC`                                                        | A binary serializer or deserializer is called without a codec            |
| `SnapshotSetInvalidInputError` | `INVALID_CODEC_RESULT`, `NON_INJECTIVE_CODEC`                                  | The codec fails or encodes two distinct values to the same bytes         |
| `SnapshotSetInvalidInputError` | `SERIALIZATION_LIMIT_EXCEEDED`                                                 | The set exceeds a decode cap, so its bytes could never be restored       |
| `SnapshotSetParseError`        | `INVALID_SHAPE`, `WRONG_FORMAT`                                                | The input is not an object or `Uint8Array`, or reaches the wrong decoder |
| `SnapshotSetParseError`        | `UNSUPPORTED_SCHEMA_VERSION`, `UNKNOWN_KIND`                                   | A schema version, `kind`, or binary kind tag this package cannot read    |
| `SnapshotSetParseError`        | `MISSING_VALUES`, `MISSING_HISTORY`, `VALUES_HISTORY_LENGTH_MISMATCH`          | The `values` or `history` array is absent or their lengths differ        |
| `SnapshotSetParseError`        | `INVALID_VERSION`, `INVALID_SNAPSHOTS`, `SNAPSHOT_EXCEEDS_VERSION`             | `version` or `snapshots` is not a valid, strictly increasing integer run |
| `SnapshotSetParseError`        | `INVALID_HISTORY_ENTRY`, `EMPTY_HISTORY_ENTRY`                                 | A value's history is not a non-empty array of non-negative safe integers |
| `SnapshotSetParseError`        | `HISTORY_NOT_STRICTLY_INCREASING`, `HISTORY_EXCEEDS_VERSION`                   | A history is out of order or contains a version above `version`          |
| `SnapshotSetParseError`        | `HISTORY_ORDER_VIOLATION`                                                      | A value's first toggle is not after the previous value's first toggle    |
| `SnapshotSetParseError`        | `DUPLICATE_VALUE`, `INVALID_VALUE`, `INVALID_CODEC_RESULT`                     | A decoded value repeats, fails `isValue`, or cannot be decoded           |
| `SnapshotSetParseError`        | `INVALID_MAGIC`, `UNSUPPORTED_ENVELOPE_VERSION`, `UNSUPPORTED_PAYLOAD_VERSION` | Binary bytes identify another package or an unknown format version       |
| `SnapshotSetParseError`        | `INVALID_SECTION_GEOMETRY`, `MISALIGNED_SECTION`, `TRUNCATED_PAYLOAD`          | Binary section counts, alignment, or declared length do not reconcile    |
| `SnapshotSetParseError`        | `NONZERO_PADDING`, `INVALID_PACKAGE_HEADER`                                    | A reserved byte is nonzero or the package header is invalid              |
| `SnapshotSetParseError`        | `UNSTABLE_BUFFER`, `DECODE_BUDGET_EXCEEDED`, `INTEGRITY_MISMATCH`              | Shared or resizable storage, a cap exceeded, or a CRC-32 mismatch        |

## Performance

Re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/snapshot-set`
on the target hardware before using these figures for a runtime decision. Every timed body rebuilds its structure from
scratch, so each row includes construction. The table reports, for 100,000 elements, the median of five p50 latencies in
milliseconds: one Vitest run with `--repeats 4` of `__tests__/bench/snapshot-set.bench.ts` under Node.js 26.13.1 on an
Apple M1 Pro, macOS 14.4.1, arm64, the statistic the [benchmark gallery](../../evidence/benchmarks/README.md) uses. The
baseline is a live `Set` for current membership plus a `Map` from snapshot id to a full clone of that `Set`.

| Workload over 100,000 elements                  | `snapshotSet` | Naive full-copy `Set`/`Map` |
| ----------------------------------------------- | ------------- | --------------------------- |
| Construct                                       | 15.75         | 4.01                        |
| Mutate, no snapshots                            | 26.04         | 13.22                       |
| Mutate with a snapshot every 10,000 operations  | 24.57         | 44.91                       |
| `hasAt` against the oldest snapshot after churn | 43.57         | 36.21                       |
| `valuesAt` on the oldest snapshot after churn   | 42.54         | 36.21                       |

Plain construction and mutation favor the naive baseline, which has no registry or toggle-history bookkeeping to pay
for. The picture flips once snapshots enter the workload: cloning a 100,000-element `Set` on every snapshot costs about
1.8 times what O(1) `createSnapshot()` costs, and the gap widens with size and snapshot frequency. `hasAt` and
`valuesAt` after heavy churn cost more than a hash lookup into an already-cloned `Set`, which is the O(log h) and O(r
log h) price paid for O(1) mutation and snapshot cost.

## How it works

Each value gets a list of the versions at which it effectively toggled — the moments an `add` found it absent or a
`delete` found it present. A no-op `add` or `delete` appends nothing, so a value's effective mutations strictly
alternate insert, delete, insert, and presence at any version is parity: a value is present at version `t` exactly when
the count of its toggle entries at or below `t` is odd. `createSnapshot()` shares the counter that `add`/`delete` bump,
so minting an id is one increment and one `Set` insert.

`hasAt(id, value)` binary-searches that value's toggle list for the count of entries at or below `id` and checks its
parity. `valuesAt(id)` binary-searches the registry for the last value registered at or before `id` — sound because
first-registration order makes a value's first toggle version strictly increasing by registry index — then walks only
that prefix applying the same parity check. Values keep their registry index for the structure's lifetime, even after
being removed and re-added, which is what keeps a snapshot's iteration order fixed forever.

## References

- [Implement a Set with Readable Snapshots](https://prachub.com/interview-questions/implement-a-set-with-readable-snapshots)
  — the source problem, including its comparison of full-copy, copy-on-write, and version-history strategies.

## License

`knotkit/snapshot-set` is available under the [MIT License](../LICENSE).

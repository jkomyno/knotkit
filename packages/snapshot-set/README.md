# `@knotkit/snapshot-set`

[![npm version](https://img.shields.io/npm/v/@knotkit/snapshot-set?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/snapshot-set)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/snapshot-set?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fsnapshot-set)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fsnapshot-set&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fsnapshot-set)

`@knotkit/snapshot-set` is a mutable set whose `createSnapshot()` calls stay readable for the lifetime of the structure.
Take a snapshot, keep mutating, and every `hasAt`/`valuesAt` query against that snapshot's id keeps answering exactly as
it did the moment `createSnapshot()` returned.

That shape — "was this value present at that moment?" — sits under MVCC reads, undo stacks, time-travel debugging, and
any audit trail over membership. The source problem is
[Implement a Set with Readable Snapshots](https://prachub.com/interview-questions/implement-a-set-with-readable-snapshots).

The naive answer is to copy the whole set on every snapshot. That makes `createSnapshot()` cost O(n) and memory grow as
snapshots times size, which collapses on the workload that motivates the structure: many mutations, few snapshot reads.
`@knotkit/snapshot-set` instead stores one toggle-version history per value. Snapshots copy nothing; `createSnapshot()`
is O(1).

## Install

```bash
bun add @knotkit/snapshot-set
```

## Use

```ts
import { snapshotSet } from '@knotkit/snapshot-set'

const set = snapshotSet(['a'])

const s1 = set.createSnapshot()
set.delete('a')

set.has('a') // false
set.hasAt(s1, 'a') // true — the snapshot is unaffected by the later delete
```

`add` and `delete` are no-ops when they would not change membership, and both report whether they changed anything:

```ts
set.add('a') // true, 'a' was not present
set.add('a') // false, already present
set.delete('z') // false, 'z' was never present
```

`values()` and `valuesAt(id)` iterate in first-registration order — the order a value was first added, not the order
`Set` would give after a delete-then-re-add:

```ts
const s = snapshotSet<string>()

s.add('a')
s.add('b')
s.add('c')
s.delete('b')
s.add('b')
;[...s.values()] // ['a', 'b', 'c'] — 'b' keeps its original position
```

A plain `Set` would yield `['a', 'c', 'b']` here, since re-adding a removed value moves it to the end.
`@knotkit/snapshot-set` deliberately diverges: a snapshot's iteration order must never change after it is taken, and
letting a later `add` reorder history would violate that.

Values are compared the way `Map` and `Set` compare keys, with `SameValueZero`: objects match by reference, `NaN`
matches itself, and `0` matches `-0`.

## API

`snapshotSet<T>(values?)` returns a `SnapshotSet<T>`, optionally pre-populated from an iterable in iteration order. A
duplicate in the iterable is a silent no-op, matching `add`'s no-op-on-present rule — unlike the growable
`@knotkit/disjoint-set` factories, which reject duplicates.

| Member             | Description                                                           | Complexity                |
| ------------------ | --------------------------------------------------------------------- | ------------------------- |
| `kind`             | Storage layout discriminant, `'version-chain'`                        | O(1)                      |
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

`hasAt` and `valuesAt` throw when `id` was never returned by `createSnapshot()` — including a version number the
structure passed through internally but never handed out as a snapshot id. Two `createSnapshot()` calls with nothing
mutated between them return different ids that answer identically for every value; `release`-style reclamation of old
ids is deliberately not part of this contract yet (see Deferred work below), which is why validity is scoped to exactly
the ids `createSnapshot()` returned rather than any number in range.

`values()` and `valuesAt(id)` cover the state at the moment they were called: mutating the set while iterating does not
extend or truncate the walk.

All operations mutate in place. Do not share one instance across threads.

### `valuesAt` cost, read carefully

`valuesAt(id)` costs O(r log h), where `r` is the number of values _registered_ at or before that snapshot — not the
number the result actually contains. A value removed long before the snapshot still counts toward `r`, because the
implementation cannot know it is gone without checking it, and checking it is exactly the O(log h) parity search. On a
long-lived set that has registered many distinct values, an old snapshot's `valuesAt` call pays for all of them even if
the snapshot itself was nearly empty. Bounding this further needs a different storage layout — see Deferred work.

### Enumerate the layouts

`SNAPSHOT_SET_KINDS` lists every `kind` this package ships. Only `'version-chain'` exists today; the array is exported
so a caller sweeping Knotkit layouts writes the same code here as everywhere else, and so a second layout has one
obvious place to land.

## Save and restore

The unsuffixed pair is canonical binary: `serializeSnapshotSet` returns a `Uint8Array`, and `deserializeSnapshotSet`
validates and restores it. The `Json` pair — `serializeSnapshotSetJson` and `deserializeSnapshotSetJson` — produces and
accepts the inspectable plain-object projection.

```ts
import {
  deserializeSnapshotSet,
  deserializeSnapshotSetJson,
  serializeSnapshotSet,
  serializeSnapshotSetJson,
  snapshotSet,
} from '@knotkit/snapshot-set'
import { stringCodec } from '@knotkit/wire'

const set = snapshotSet(['a', 'b'])
const s1 = set.createSnapshot()
set.delete('a')

const binary = serializeSnapshotSet(set, stringCodec)
const restored = deserializeSnapshotSet(binary, { codec: stringCodec })
restored.hasAt(s1, 'a') // true — the id survives the round trip

const json = serializeSnapshotSetJson(set)
// { schemaVersion: 1, kind: 'version-chain', values: ['a', 'b'], history: [[1, 4], [2]], snapshots: [3], version: 4 }
const restoredJson = deserializeSnapshotSetJson(JSON.parse(JSON.stringify(json)))
```

Choose the binary pair when the storage or transport accepts bytes and compact canonical output matters. Choose the
`Json` pair when a human, JSON-only system, or schema-free inspection step must read or edit the projection. Both
capture every registered value, including currently absent ones, each value's toggle history, every minted snapshot id,
and the current version counter.

Binary uses the shared [`@knotkit/wire` envelope](../wire#binary-envelope), delta-encodes sorted histories, right-sizes
integer runs, and can include the optional CRC-32 integrity section through `{ integrity: true }`. It requires an
`ElementCodec<T>` on serialize and the matching codec on restore. A caller-supplied codec must be injective under the
set's equality relation: if distinct values encode to the same bytes, the round-trip contract does not hold. The shipped
`@knotkit/wire` codecs satisfy that contract for their documented domains. Omitting the codec is a caller mistake rather
than a property of the bytes, so both binary functions throw `SnapshotSetInvalidInputError` with
`MISSING_ELEMENT_CODEC`, and a codec that fails or repeats bytes throws `INVALID_CODEC_RESULT` or `NON_INJECTIVE_CODEC`
from the same class.

The JSON projection starts with `schemaVersion: 1` and survives `structuredClone` and `JSON.stringify` when its values
do. Data decoded from JSON should start as `unknown`; pass a value type guard to validate every value and recover a
narrower type:

```ts
const decoded: unknown = JSON.parse(stored)
const restoredStrings = deserializeSnapshotSetJson(decoded, {
  isValue: (value): value is string => typeof value === 'string',
})
// SnapshotSet<string>
```

Both decoders reject malformed state with `SnapshotSetParseError`. Binary additionally validates envelope geometry,
declared counts, integer widths, decode budgets, codec results, and integrity when present before materializing the set.

| Function                                      | Description                                    | Complexity |
| --------------------------------------------- | ---------------------------------------------- | ---------- |
| `serializeSnapshotSet(set, codec, options?)`  | Writes canonical binary state bytes            | O(k + m)   |
| `deserializeSnapshotSet(bytes, options)`      | Validates binary and restores a live set       | O(k + m)   |
| `serializeSnapshotSetJson(set)`               | Produces the plain-object state projection     | O(k + m)   |
| `deserializeSnapshotSetJson(value, options?)` | Validates a projection and restores a live set | O(k + m)   |

`k` is the number of registered values and `m` is the total number of effective mutations recorded across their
histories. A round trip preserves `kind`, `size`, `values()` order, and every `hasAt`/`valuesAt` answer for every id
minted before serialization, including ids the caller still holds.

## Errors

`@knotkit/snapshot-set` throws two error classes, both from
[`@knotkit/errors`](https://www.npmjs.com/package/@knotkit/errors): `SnapshotSetInvalidInputError` for a caller misusing
the live API and `SnapshotSetParseError` for either deserializer rejecting malformed state. Each carries
`packageName: '@knotkit/snapshot-set'`, a category `_tag`, and a `code` from its exact category union.
`SnapshotSetErrorCode` combines both category unions. Category follows the cause, not the call site:
`deserializeSnapshotSet` without a codec throws `SnapshotSetInvalidInputError`, because untrusted bytes are not what
went wrong.

```ts
import { SnapshotSetInvalidInputError, snapshotSet } from '@knotkit/snapshot-set'

const set = snapshotSet(['a'])

try {
  set.hasAt(999, 'a')
} catch (error) {
  if (error instanceof SnapshotSetInvalidInputError) {
    error.code // 'SNAPSHOT_ID_NOT_MINTED'
  }
}
```

**Serialization is faithful, not canonical.** Two structures with identical observable behavior can serialize
differently if they took different mutation paths — an `add` followed by a `delete` of the same value between two
snapshots leaves two toggle entries behind that a canonicalized form would collapse away. Canonicalizing would mean
renumbering versions, which would invalidate ids a caller already holds. This is the opposite trade from
`@knotkit/disjoint-set`, whose serialization _is_ canonical: that package exposes no ids, so nothing constrains it to
preserve a numbering scheme, and two structures with the same partition always serialize identically.

## Performance

### JSON serialization qualification (2026-09-01)

Against the immutable [pre-optimization baseline](../../docs/evaluations/serialization/baseline.json), positive deltas
mean faster and negative deltas mean slower. Each range covers the named JSON benchmarks at N = 1,000 and N = 10,000 and
averages two retained whole-package runs per engine.

| Runtime                                    | Serialize delta | Deserialize delta | Maximum RME |
| ------------------------------------------ | --------------- | ----------------- | ----------- |
| Bun 1.4.0 / JavaScriptCore `0f966e81`      | -8.5% to 1.8%   | 6.1% to 11.6%     | 0.69%       |
| Node.js 24.20.0 / V8 `13.6.233.17-node.53` | 5.4% to 5.7%    | 4.0% to 17.2%     | 1.35%       |

Decoding now validates, copies, and restores state in one traversal, but history rebuilding and value-registry work
still dominate. Encoding keeps the existing iterator-based capture because indexed preallocation regressed
JavaScriptCore, so the package does not meet 15% in every case.

These figures are historical. Re-run `bun --bun run --filter @knotkit/snapshot-set bench` on the target hardware before
using them for a runtime decision. Every timed body rebuilds its structure from scratch, so each row includes
construction. The table reports the fastest sample of each benchmark at 100,000 elements, in milliseconds — the sample
least disturbed by garbage collection. Speed varies by machine.

The naive baseline is a live `Set` for current membership plus a `Map` from snapshot id to a full clone of that `Set` —
the full-copy strategy from the table above.

| Workload over 100,000 elements                  | `snapshotSet` | Naive full-copy `Set`/`Map` |
| ----------------------------------------------- | ------------- | --------------------------- |
| Construct                                       | 12.87         | 3.37                        |
| Mutate, no snapshots                            | 17.79         | 10.03                       |
| Mutate with a snapshot every 10,000 operations  | 17.17         | 33.67                       |
| `hasAt` against the oldest snapshot after churn | 33.18         | 24.73                       |
| `valuesAt` on the oldest snapshot after churn   | 30.98         | 22.47                       |

Plain construction and mutation favor the naive baseline: a raw `Set` has no registry indirection or toggle-history
bookkeeping to pay for. The picture flips once snapshots enter the workload — cloning a 100,000-element `Set` on every
snapshot costs roughly twice what `snapshotSet`'s O(1) `createSnapshot()` costs, and the gap widens with size and
snapshot frequency. `hasAt`/`valuesAt` after heavy churn cost more for `snapshotSet` than a single hash lookup into an
already-cloned `Set`, which is the O(log h) and O(r log h) prices this design chooses to pay in exchange for O(1)
mutation and snapshot cost.

## How it works

Each value gets a list of the versions at which it effectively toggled — the moments an `add` found it absent or a
`delete` found it present. A no-op `add` or `delete` appends nothing, so a value's effective mutations strictly
alternate insert, delete, insert. That means presence at any version is just parity: a value is present at version `t`
exactly when the count of its toggle entries at or below `t` is odd.

`createSnapshot()` shares the same counter that `add`/`delete` bump. Minting an id is one increment and one `Set` insert
— nothing is copied, and memory grows with the number of effective mutations, not with the number of snapshots taken.

Worked example: `add('a')`, `add('b')`, `createSnapshot()`, `delete('a')`, `createSnapshot()`, `add('a')`, `add('c')`,
`createSnapshot()`.

```text
version:  1     2     3     4     5     6     7     8
event:    +a    +b    S     -a    S     +a    +c    S
                      |           |                 |
                      s1 = 3      s2 = 5             s3 = 8

Toggle versions, one entry per effective mutation:

  a -> [1, 4, 6]
  b -> [2]
  c -> [7]

Presence at version t = (count of entries <= t) is odd:

  hasAt(3, 'a')  entries <= 3 -> [1]        1 entry,  odd   -> true
  hasAt(5, 'a')  entries <= 5 -> [1, 4]     2 entries, even -> false
  hasAt(8, 'a')  entries <= 8 -> [1, 4, 6]  3 entries, odd  -> true
  hasAt(3, 'c')  entries <= 3 -> []         0 entries, even -> false
```

`hasAt(id, value)` binary-searches that value's toggle list for the count of entries at or below `id` and checks its
parity — O(log h). `valuesAt(id)` additionally binary-searches the registry for the last value registered at or before
`id` (sound because first-registration order makes a value's first toggle version strictly increasing by registry
index), then walks only that prefix applying the same parity check — O(r log h) rather than scanning every value ever
registered.

Values are registered in first-registration order and keep their registry index for the structure's lifetime, even after
being removed and re-added. That stability is what keeps a snapshot's iteration order fixed forever: nothing about a
later mutation can move an earlier value's position.

### Strategy comparison

The source problem asks for a comparison against full-copy and copy-on-write strategies. `n` is the current size, `s`
the number of snapshots, `m` the number of effective mutations, `h` the toggle count for one value, `k` the number of
values ever registered, and `r` the number registered at or before the queried snapshot.

| Strategy                               | `createSnapshot()` | `add` / `delete` | `hasAt`    | `valuesAt`    | Retained memory |
| -------------------------------------- | ------------------ | ---------------- | ---------- | ------------- | --------------- |
| Full copy                              | O(n)               | O(1)             | O(1)       | O(n)          | O(s \* n)       |
| Copy-on-write trie (HAMT)              | O(1)               | O(log32 n)       | O(log32 n) | O(n)          | O(m \* log32 n) |
| Per-key version history (this package) | O(1)               | O(1)             | O(log h)   | O(r \* log h) | O(k + m)        |

Version chains win on mutation and snapshot cost and lose on `valuesAt`, which walks every value registered by that
snapshot rather than only those still present in it. That is the right trade for a workload of many mutations and few
snapshot reads, and the wrong one for a snapshot-iteration-heavy workload — see Deferred work.

## Deferred work

- **A persistent-trie (HAMT) layout as a second `kind`.** Trigger: a workload with many snapshots and heavy `valuesAt`
  use, or a need for history reclamation that falls out of garbage collection rather than an explicit API.
- **`release(snapshotId)` and history reclamation.** Without it, history never shrinks: memory grows monotonically with
  effective mutations for the structure's lifetime. Trigger: a long-lived structure where that unbounded growth becomes
  a real memory concern. Validity is already scoped to exactly the ids `createSnapshot()` returned (not any number in
  range), which keeps room for `release` to arrive later without a breaking change.
- **`sizeAt(id)`.** Derivable from `valuesAt` today at the same cost, so it is not exposed yet. A HAMT layout would make
  it O(1), which would make adding it now premature — its complexity would jump an order of magnitude on a later layout
  rather than staying stable.

The source problem calls the current-state and historical membership predicates `contains`/`containsAt`. This package
names them `has`/`hasAt`, matching `Set.prototype.has` and `@knotkit/disjoint-set`'s `has`.

## References

- [Implement a Set with Readable Snapshots](https://prachub.com/interview-questions/implement-a-set-with-readable-snapshots)
  — the source problem, including the strategy comparison and the two follow-ups that shaped the deferred work above.

## License

`@knotkit/snapshot-set` is available under the [MIT License](./LICENSE).

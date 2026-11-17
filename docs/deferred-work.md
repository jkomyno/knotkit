# Deferred work

Work a package has knowingly left undone, with the trigger that would justify doing it. Package READMEs describe what
ships; this file holds what does not ship yet, so a reader deciding whether to open an issue can see that the gap is
known and what evidence would move it.

This file is scoped to packages that exist. A structure the tree has not started belongs in
[`../FUTURE.md`](../FUTURE.md) instead, so that a missing package is never mistaken for a missing feature.

## `@knotkit/heap`

- **`replaceRoot`/`pushPop` fused operations** for top-k workloads. Trigger: a consumer that needs them.
- **`drain()` convenience iterator.** Destructive-iteration semantics need their own design pass.
- **Exported `lessThan`/`greaterThan`** order-derived predicates. Internal and test-local for now.
- **Subpath exports.** Only with bundle-size evidence that `sideEffects: false` tree-shaking is insufficient.

## `@knotkit/bitset`

- **Run containers in the `roaring` layout.** The published format's third container form compresses long contiguous
  runs. Trigger: a measured workload whose ids arrive as long runs, where the bitmap a run occupies shows in a profile.
- **A RoaringFormatSpec-compatible portable format pair.** The payload already writes the spec's no-run layout, so a
  portable pair is a re-framing. Trigger: a caller that must hand an artifact to another language's Roaring
  implementation.
- **A prefix-count index for `rank`/`at`.** Both walk from the nearer end of the bitmap or the chunk directory today,
  which is `O(maxId / 32)` for `dense` and `O(c)` for `roaring` in the worst case. Trigger: a caller that calls `rank`
  per id over a set spanning more than about 10^7 ids, where the scan shows in a profile.
- **Descending iteration.** `floor` answers one step down; a full descending walk is `floor(id - 1)` repeated, guarded
  at `0`. Trigger: a caller that walks downward often enough for repeated `floor` calls to show in a profile.
- **`toggle(id)` and symmetric difference.** `toggle` is reserved in the vocabulary and unbanned for that reason.
  Trigger: a caller that flips membership rather than adding or deleting.
- **`retain(predicate)`, `trim()`, and a pre-size hint.** A `dense` bitset keeps its high-water capacity until `clear`
  so a largest id that comes and goes never reallocates. Trigger: a caller that must shrink memory after a burst without
  clearing, or that builds a `dense` set whose doubling copies show in a profile.

## `@knotkit/cache`

- **Asynchronous lookup** (`getOrCompute`, shared in-flight lookups, failure-dependent expiry). It is asynchronous and
  belongs one layer above a synchronous `Cache`. Trigger: a caller that wraps `Cache` in a `Map<K, Promise<V>>` to
  deduplicate lookups.
- **TinyLFU or LFU admission.** Would reuse `@knotkit/scalar-sketch` Count-Min. Trigger: a workload where `s3-fifo`
  measurably misses more than a frequency-admitted policy.
- **Per-entry expiry.** Source-compatible later as an optional third `set` argument. Trigger: a caller whose entries
  need different lifetimes in one cache.
- **Serialization.** Trigger: a caller that must warm a cache across processes.
- **Time-to-idle expiry.** It makes every read a write and collapses what `peek` promises. Trigger: a caller that cannot
  express session lifetime with `timeToLive`.
- **`resize`.** It moves every policy's queue targets mid-trace. Trigger: a caller that must shrink memory at runtime.
- **FIFO as a `kind`.** `sieve` dominates it on the pinned traces. Trigger: a measured trace where plain FIFO beats
  `sieve`.

## `@knotkit/deque`

- **Serialization.** Trigger: a caller that must persist or transfer a queue or window across processes.
- **`int32-array`, `uint32-array`, and `bigint64-array` layouts.** `float64-array` already holds every integer up to
  2^53 exactly; a narrower layout only halves memory. Trigger: a caller whose integer buffer exceeds its memory budget
  as `Float64Array`.
- **Shrinking after a burst.** Storage grows by doubling and only `clear` returns it to its starting size, as in Rust's
  `VecDeque` and Java's `ArrayDeque`. Trigger: a caller whose memory stays high after a burst it cannot `clear`.

## `@knotkit/snapshot-set`

- **A persistent-trie (HAMT) layout as a second `kind`.** Trigger: a workload with many snapshots and heavy `valuesAt`
  use, or a need for history reclamation that falls out of garbage collection rather than an explicit API.
- **`release(snapshotId)` and history reclamation.** Without it, history never shrinks: memory grows monotonically with
  effective mutations for the structure's lifetime. Trigger: a long-lived structure where that unbounded growth becomes
  a real memory concern. Validity is already scoped to exactly the ids `createSnapshot()` returned, not any number in
  range, which keeps room for `release` to arrive later without a breaking change.
- **`sizeAt(id)`.** Derivable from `valuesAt` today at the same cost, so it is not exposed yet. A HAMT layout would make
  it O(1), so adding it now would let its complexity jump an order of magnitude on a later layout rather than staying
  stable.

## `@knotkit/trie`

- **A prefix-presence query** ("does any stored key extend this prefix?"). Cheap to add to either layout, and distinct
  from `has`, which is exact. Trigger: a second caller that needs it; autocomplete-style consumers are the likely shape.
- **A cache-friendlier children layout** (sorted parallel arrays, or a double-array). Prototypes of both ran slower than
  `Map` children on the benchmark corpora, because string hashing in V8 is fast and fan-out is modest; the win, if any,
  is in memory density. Trigger: a memory-bound deployment where node count, not walk speed, is the limit.
- **Fuzzy or bounded-edit-distance matching.** A character-level concern, orthogonal to segment keys, and available in
  dedicated search packages. Trigger: a caller needing typo-tolerant slug resolution, which would justify its own
  package rather than a `kind` here.

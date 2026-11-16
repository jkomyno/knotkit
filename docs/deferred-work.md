# Deferred work

Work a package has knowingly left undone, with the trigger that would justify doing it. Package READMEs describe what
ships; this file holds what does not ship yet, so a reader deciding whether to open an issue can see that the gap is
known and what evidence would move it.

This file is scoped to packages that exist. A structure the tree has not started belongs in
[`../FUTURE.md`](../FUTURE.md) instead, so that a missing package is never mistaken for a missing feature.

## `@knotkit/heap`

- **`delete(value)` on the indexed priority queues**, so a scheduler can cancel a resident entry instead of only
  re-keying it. Trigger: the first consumer that must remove without popping; today it builds a `Map` of stale entries
  and re-checks on pop, which the capability record routes it to.
- **Iteration over a heap in extraction order**, so `for (const value of heap)` works and a caller does not need a
  `while (heap.size > 0) heap.pop()` loop. Trigger: the first caller that asks; `drain()` below is the destructive
  version of the same design question.
- **`replaceRoot`/`pushPop` fused operations** for top-k workloads. Trigger: a consumer that needs them.
- **`drain()` convenience iterator.** Destructive-iteration semantics need their own design pass.
- **Exported `lessThan`/`greaterThan`** order-derived predicates. Internal and test-local for now.
- **Subpath exports.** Only with bundle-size evidence that `sideEffects: false` tree-shaking is insufficient.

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

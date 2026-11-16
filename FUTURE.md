# Future work

Work the tree has knowingly not started, with the trigger that would justify starting it. This file is tree-level:
[`docs/deferred-work.md`](./docs/deferred-work.md) holds per-package work a shipping package leaves undone, and
[`docs/design/`](./docs/design) holds the reasoning behind what already ships.

A reader deciding whether to open an issue can use this file to see that a gap is known, what it would cost, and what
evidence would move it. Nothing here is promised; an entry without a trigger is a wish, and wishes do not belong here.

## Missing breadth exactly where agents ask first

Knotkit's five invariants make it predictable, but predictability only helps if the tree covers the problems a caller
arrives with. Today it does not, and the missing packages are not the obscure ones: they are the structures a coding
agent reaches for in the first minute of a task, before it has any evidence that a sketch, a trie, or an evolutionary
search is the right shape. The tree currently routes those callers outward — `docs/CHOOSING.md` says "a general graph
library — nothing here" while `problems/mst` and `problems/min-cut` hand-roll one — which means the invariants an agent
learned on `@knotkit/heap` stop applying at exactly the moment it leaves.

Two things are missing, and they cost differently.

The first is **breadth of the shipped contracts**. The candidates below are ordered by how often a caller asks for them
and by how cheaply they fit the existing layers. Each is a column in the L2 structure row of the tower, not a new
concept.

| Need                                                   | Shape it would take                                                                                       | Trigger                                                                                            |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| traverse and query a weighted graph, not just its MST  | `@knotkit/graph` — adjacency layouts behind `kind`, with `problems/mst` and `problems/min-cut` as callers | one external caller needs shortest paths, or a second problem re-implements adjacency              |
| bounded cache with eviction                            | `@knotkit/lru` — `kind` per eviction policy, `Map`-backed and intrusive-list layouts                      | the first caller that needs eviction and cannot express it with `snapshotSet`                      |
| double-ended queue, ring buffer, fixed-capacity window | `@knotkit/deque` — array and typed-array layouts                                                          | two packages hand-roll index arithmetic over one array                                             |
| ordered map, ordered set, order statistics             | `@knotkit/ordered-map` — skip list and B-tree layouts behind `kind`                                       | a caller needs "k-th smallest" or a range scan; neither exists in the platform `Map`               |
| range aggregates over a mutable array                  | `@knotkit/fenwick` and `@knotkit/segment-tree` — one contract, two prefix layouts                         | a benchmarked problem arrives whose naive scan dominates its profile                               |
| dense bit manipulation, set algebra over ids           | `@knotkit/bitset` — `Uint32Array` and roaring-style layouts                                               | a caller filters membership over more than 10^6 ids, where `Set<number>` exceeds its memory budget |

The second is **density inside the packages that do ship**. `@knotkit/heap` has no `delete`, so a scheduler can lower a
key but cannot cancel an entry, and it exposes no iterator, so the first line a caller writes —
`for (const value of heap)` — does not compile. Both are recorded per package in
[`docs/deferred-work.md`](./docs/deferred-work.md) rather than here, because they need a design pass on a package that
exists, not a new package. They are named in this section only because they decide whether a caller stays, which is the
same question the table above answers.

Triggers, not dates. A row moves when the stated evidence appears, and not because the tree looks incomplete without it:
a package that ships because a table had a gap is a package somebody has to keep correct forever.

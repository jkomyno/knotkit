---
name: formal-verification
description:
  Check Knotkit data structure changes against bounded TLA+ models and their reference algorithms. Use when a structure,
  layout, policy, sketch, or its public contract changes.
---

# Verify a structure

From the repository root, run `bun install --frozen-lockfile` and `bun run check:structures`. To check one or more
packages while editing, pass their directory names, for example `bun run check:structures cache snapshot-set`. The
complete run is part of Bun CI and root `verify`.

For deque growth costs, reservoir sampling probabilities, Count-Min frequency guarantees, ordered-map spans and
positional search, or HNSW search, also run `bun run check:proofs` with Dafny 4.11.0. The
[symbolic proof record](../../../verification/proofs/README.md) states the cost and randomness assumptions, maps the
theorems to the implementation, and explains the finite-count and limiting arguments.

## Coverage record

Baseline implementation review (subsequent package additions have their own coverage rows):
`3c32a5a037e960d31af524c368dea856a1c178fc`. For each row, the implementation is under `packages/<package>/src`. Open the
named factory through its package entrypoint. The package README explains the design and cites its sources. The models
are in `verification/models`. Exact actions, observations and bounds live beside each replay in
`verification/{structures,cache,sketches}.mjs`.

| Package and implementation                                           | Property and source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Finite domain                                                                                                                                            |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bitset, both factories in __BITSET_LAYOUTS                           | Insertion and deletion implement set union and difference. Membership, ordered iteration and inclusive rank agree across a word and a Roaring chunk boundary. [Roaring](https://arxiv.org/abs/1402.6407)                                                                                                                                                                                                                                                                                             | IDs 31, 32, 65536. Four actions deep.                                                                                                                    |
| cache, __CACHE_LAYOUTS and customCache                               | A write retains its key, and eviction brings weight within capacity. Compare the actual victims and reads to independent LRU, SIEVE and S3-FIFO policy models under `packages/cache/__tests__/unit/helpers`. Custom also checks that a missing victim and a reentrant read leave the resident intact. The package README records its weighted S3-FIFO adaptation. [SIEVE](https://www.usenix.org/conference/nsdi24/presentation/zhang-yazhuo) and [S3-FIFO](https://doi.org/10.1145/3600006.3613147) | Three keys. Unit capacity 2 through six calls. Weights 1, 2, 3 and capacity 4 through four calls, with a clock tick equal to the TTL.                    |
| cas, contentAddressedStore                                           | An add makes the artifact addressable. Repeating it preserves the stored header and writes once. Reading corrupted bytes reports ADDRESS_MISMATCH.                                                                                                                                                                                                                                                                                                                                                   | Two distinct one-byte headers, injective test hash, sequential Map backend, three adds.                                                                  |
| deque, __DEQUE_LAYOUTS                                               | A bounded double-ended queue represents an ordered sequence. Mutating either end returns the removed value, including opposite-end eviction on overflow.                                                                                                                                                                                                                                                                                                                                             | Capacity 2, two distinct values, four end operations, depth five.                                                                                        |
| disjoint-set, indexedDisjointSet and __GROWABLE_DISJOINT_SET_LAYOUTS | Union merges equivalence classes. All distinct pairs and the partition count must agree after every prefix. [Tarjan and van Leeuwen](https://doi.org/10.1145/62.2160)                                                                                                                                                                                                                                                                                                                                | Three initial elements, three union pairs, depth four.                                                                                                   |
| e-graph, eGraph                                                      | Eager congruence and minimum additive tree cost match an explicit partition and bounded tree enumeration, including cyclic classes. [Contract](../../../packages/e-graph/README.md)                                                                                                                                                                                                                                                                                                                  | Two leaves, two unary parents, four union operations through depth four.                                                                                 |
| frequency-table, __FREQUENCY_TABLE_LAYOUTS                           | Frequencies, prefixes, a half-open range, rank selection, and rejected removals agree with an array of counts. [Fenwick](https://doi.org/10.1002/spe.4380240306)                                                                                                                                                                                                                                                                                                                                     | Three keys in a five-key domain, seven actions through depth four.                                                                                       |
| graph, __GRAPH_LAYOUTS and gridAdjacency                             | Storage represents the specified edge relation. Check edge count and rows, list edits and predecessors, and orthogonal or diagonal grid adjacency with closed cells. [Saad, §3.4](https://www-users.cse.umn.edu/~saad/IterMethBook_2ndEd.pdf)                                                                                                                                                                                                                                                        | Three vertices, three possible edges, both directions of graph construction, depth three. List edits to depth four. Every open-cell mask on a 2×2 board. |
| graph, dijkstra                                                      | Enumerate paths independently. Check distances, parents, and which rows expand before the last requested target settles or the frontier empties.                                                                                                                                                                                                                                                                                                                                                     | Four vertices, 32 edge subsets, and 8 goal subsets across all graph layouts. Includes duplicate and unreachable goals.                                   |
| heap, all four heap and four indexed queue factories                 | Draining yields the sorted multiset. Root replacement returns the old extreme and preserves size. Updating a resident queue key preserves the value-to-key mapping and the extreme entry. See the heap README for the array and sift algorithms.                                                                                                                                                                                                                                                     | Three heap keys with repeats or two distinct queue values with a rekey. Depth five, both orders, binary and ternary branching.                           |
| inverted-index, invertedIndex                                        | Exact posting lists and the union of two lists contain each matching record ID once in input order. [Index contract](../../../packages/inverted-index/README.md)                                                                                                                                                                                                                                                                                                                                     | Four records (empty, repeated first key, second key, both with a duplicate), through depth four.                                                         |
| prefix-index, prefixIndex                                            | Distinct sorted keys and bounded prefix enumeration agree with an ordered set model. [Prefix index contract](../../../packages/prefix-index/README.md#formal-verification)                                                                                                                                                                                                                                                                                                                           | Six string keys through depth four, six prefixes and four limits, including misses between keys and past the end.                                        |
| rate-limit, __RATE_LIMITER_LAYOUTS and keyedRateLimitTable           | Every decision, each denial's least whole wait, every peek still askable, and the time the state stays unfresh agree with an independent counter, exact log, two-window counter or two-number bucket. The table answers a tracked key, a refused one, an untracked one and an impossible weight as its bound and the forget-only-when-fresh rule require. [GCRA](https://brandur.org/rate-limiting) · [two-window counter](https://blog.cloudflare.com/counting-things-a-lot-of-different-things/)   | Capacity 2, window 4 ticks, refill 1, five actions through depth six: 19,531 histories per plan. The table holds one key under a bound of one.           |
| term-index, termIndex                                                | Counted postings and corpus statistics agree with token sequences. Single-term BM25 ranks agree by integer cross multiplication, and a document scan checks multi-term scores and order. [Term index contract](../../../packages/term-index/README.md#formal-verification)                                                                                                                                                                                                                           | Five token lists through depth four, including empty documents, repetitions, equal scores, an absent term and an eligible-ID filter.                     |
| sampling, reservoirSampler                                           | Vitter's Algorithm R retains the first two items, then replaces exactly the selected slot if it falls inside the reservoir. [Algorithm R](https://doi.org/10.1145/3147.3165)                                                                                                                                                                                                                                                                                                                         | Five items, five small draw words or a maximum word followed by 1. This reaches both acceptance and rejection at the upper boundary.                     |
| ordered-map, __ORDERED_MAP_LAYOUTS                                   | Sorted entries, inclusive rank, selection and a half-open range agree after set, replacement and deletion. [Pugh](https://drum.lib.umd.edu/items/56c44671-3973-46b6-9e52-f71dc95af178) · [Span and selection proof](../../../verification/proofs/README.md#indexed-skip-list)                                                                                                                                                                                                                        | Three keys, seven actions through depth four, with growing, shrinking and equal tower heights.                                                           |
| scalar-sketch, sixteen scalar factories                              | A stream combines singleton states by union of bits, maximum rank, sum of counters, or minimum signature coordinate. Independent hash replay also checks the actual coordinates. Compare split-stream merge and reduction with direct updates. The package's [references](../../../packages/scalar-sketch/README.md#references) identify the Parquet salts, HLL rank, Ertl estimator, Count-Min rows and min-wise sampling.                                                                          | Three values in each of four scalar domains, seed zero, depth three, one pair of target and source geometries per family.                                |
| snapshot-set, snapshotSet                                            | Every minted identity keeps the set membership it had at creation after subsequent mutations. The model copies a membership bit while the implementation looks up toggle history.                                                                                                                                                                                                                                                                                                                    | One value, add/delete/createSnapshot through depth seven. Every minted ID is queried through both historical readers.                                    |
| trie, __SEGMENTED_TRIE_LAYOUTS                                       | Shared prefixes survive insert, split, delete and prune. Exact and longest-prefix queries agree with the stored keys. [Morrison](https://doi.org/10.1145/321439.321447)                                                                                                                                                                                                                                                                                                                              | Keys a/b, a/c and a. Six operations through depth four, including queries extending each key.                                                            |

For the private budget-allocation workload, run `bun run check:structures budget-allocation` after changing search,
pruning, or upper-bound reporting. Its
[coverage record](../../../problems/budget-allocation/README.md#formal-verification) gives the finite instance family,
exact score scale, and the early-stop counterexample.

The private nearest-neighbor workload also has a verification target. Run `bun run check:structures nearest-neighbors`
for the ranked-query replays against HNSW, DiskANN, both IVF-Flat layouts and IVF-PQ. The
[workload coverage record](../../../problems/nearest-neighbors/README.md#formal-verification) names the bounds, datasets
and reachability cases. Changes to HNSW heap admission, the early-stop comparison or final ranking also require the
[symbolic proof](../../../verification/proofs/README.md#hnsw-search).

For backward liveness, run `bun run check:structures live-variables`. Both schedules must match path-based entry and
exit facts on all 256 two-block, one-variable inputs. Enqueuing successors after an entry-set change fails on mask 20,
where block 1 leads to block 0 and only block 0 reads the variable.
[Workload coverage](../../../problems/live-variables/README.md#correctness)

The private LSM compaction workload uses `bun run check:structures lsm-compaction` to compare both policies with a
newest-value map through writes, deletes, flushes, and compactions. Its
[coverage record](../../../problems/lsm-compaction/README.md#formal-verification) names the bounds and the older-run
starting state that exposes premature tombstone removal.

The e-graph negative controls distinguish both invariants. Skipping congruence rebuilding fails on the first union of
`a` and `b`, because `f(a)` and `f(b)` must also merge. Charging each child twice fails on the initial tree `f(a)`,
whose unit-cost leaf and operator cost two together.

The sorted merge uses `bun run check:structures sorted-merge` to compare a lazy stream with ordered buckets for two keys
and two sources. Up to five additions per history give 1,365 histories. Tagged items expose source order, order within a
source, and multiplicity when keys compare equal.

The scope includes stored collections, their layouts, a grid view, a content-addressed store and a reservoir sampler.
The factory inventory in `verification/check.mjs` also classifies the remaining algorithms and utilities. A new
classified factory or kind changes that check. Limits include unbounded sizes, wire formats, adversarial callbacks,
arbitrary interleavings, complexity and distributional error bounds. Each result applies to the operations and
parameters in its row.

## Read a result

The runner calls the public source entrypoints on a fresh instance for every history, including the empty history. The
pinned `tla-ts` checker explores those histories independently. Its `Agreement` invariant reads an observation through
the in-memory JSON reader and compares it with the abstract state. A replay assertion or exception also violates the
invariant. Complete runs check the number of distinct states and histories observed.

Read each TLA+ result with pstack `/statechart`. Give it the selected family model, the shared Explore module, the
bounds, and the printed history. On a failure, reproduce those calls on the named factory. Check the model rule against
the paper or package contract and inspect the replay's action mapping. If the calls violate the contract, retain and
report the shortest counterexample. If the replay or model is wrong, correct it and rerun. For example, a scratch change
making `valuesAt` consult the latest value failed at `add(x) → createSnapshot → delete(x)`. The snapshot must still
contain x.

## Maintain coverage

Review `git diff 3c32a5a037e960d31af524c368dea856a1c178fc -- packages verification` for changes since the recorded
implementation. When a contract grows, extend its operations, model, theory reference, replay, and inventory together.
New layouts sharing one contract should run the existing replay. Check that the bounds reach the changed branch. In a
disposable checkout, break that branch in the implementation, run the affected target and retain the failing public
history. Restore it and run the whole gate. Advance the sync commit only after checking the model against the new
implementation. Use pstack `/maintain-formal-verification-skill` to reconcile accumulated changes.

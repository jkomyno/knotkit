# Roadmap

Work Knotkit knowingly has not done, with the trigger that would justify doing it. A reader deciding whether to open an
issue can see here that a gap is known, what it would cost, and what evidence would move it. Nothing here is promised;
an entry without a trigger is a wish, and wishes do not belong here.

[New modules](#new-modules) holds what the project has not started. [Shipped modules](#shipped-modules) holds what a
module that ships knowingly leaves undone, so that a missing module is never mistaken for a missing feature. An entry
belongs in one section, never both.

## New modules

### Missing breadth exactly where agents ask first

Knotkit's five invariants make it predictable, but predictability only helps if the tree covers the problems a caller
arrives with. Today it does not, and the missing packages are not the obscure ones: they are the structures a coding
agent reaches for in the first minute of a task, before it has any evidence that a sketch, a trie, or an evolutionary
search is the right shape. Where the tree has no answer it routes those callers outward, which means the invariants an
agent learned on `knotkit/heap` stop applying at exactly the moment it leaves.

Two things are missing, and they cost differently.

The first is **breadth of the shipped contracts**. The candidates below are ordered by how often a caller asks for them
and by how cheaply they fit the existing layers. Each extends a layer of the tower that already exists, not a new
concept.

| Need                                        | Shape it would take                                                                                               | Trigger                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| ordered set over comparator keys            | a set view of the indexed ordered map                                                                             | a caller needs ordered set operations over noninteger keys and carries a dummy value in the map                 |
| range minima or maxima over a mutable array | `knotkit/segment-tree` for aggregates beyond the frequency sums in [frequency tables](./packages/frequency-table) | a benchmarked workload needs range minima or maxima after point updates                                         |
| budgeted monotone submodular maximization   | an L3 package of `greedy`, `lazy-greedy`, and `stochastic-greedy` solvers over an injected marginal-gain oracle   | a second problem, likely RR-set influence maximization, needs the contract `problems/budget-allocation` defines |

The second is **density inside the packages that do ship**. `knotkit/heap` has no `delete`, so a scheduler can lower a
key but cannot cancel an entry. It is recorded under [shipped modules](#shipped-modules) rather than here, because it
needs a design pass on a package that exists, not a new package. It is named in this section only because it decides
whether a caller stays, which is the same question the table above answers.

Triggers, not dates. A row moves when the stated evidence appears, and not because the tree looks incomplete without it:
a package that ships because a table had a gap is a package somebody has to keep correct forever.

### Research leads

- **Dense output and event location for ODEs.** Start with an RK23 step and cubic Hermite interpolation, then locate a
  damped oscillator's zero crossings against its analytic solution. Start when a consumer needs queries between accepted
  steps or needs to locate events without shrinking every step.
  [Continuous Extensions](https://homepage.math.uiowa.edu/~ljay/publications.dir/ContinuousExtensions.pdf)
- **EV charging-site coverage.** Given candidate sites and a budget, choose the sites that cover the most demand and
  compare greedy and lazy greedy with `problems/budget-allocation`. Start when a reproducible demand and coverage
  fixture can test whether both problems need the same marginal-gain contract.
  [AIC charging project](https://www.aic.fel.cvut.cz/projects/skoda-auto-ev-fleet-charging)
- **Online fixed-lag forecasting.** Compare a bounded-window predictor with persistence and a Kalman filter. Start when
  a reproducible stream with a known shift or noise change supports a sweep over lag, process noise, and forecast error.
  [Forecasting paper](https://arxiv.org/abs/1809.05870)
- **Coupled AIMD under shared capacity.** Simulate flows competing for one resource under injected policies, then
  compare utilization and allocation fairness. Start when a bounded deterministic trace can expose differences between
  policies that a single flow cannot. [AIMD paper](https://arxiv.org/abs/2209.13273)

## Shipped modules

### `knotkit/heap`

- **`delete(value)` on priority queues.** A scheduler can lower a key but cannot cancel an entry. Trigger: a workload
  that cancels resident entries and measures lazy deletion against an indexed removal.
- **`pushPop(value)`**. Trigger: a caller that needs to insert first and return the resulting extreme in one operation.
- **`drain()` convenience iterator.** Destructive-iteration semantics need their own design pass.
- **Exported `lessThan`/`greaterThan`** order-derived predicates. Internal and test-local for now.
- **Subpath exports.** Only with bundle-size evidence that `sideEffects: false` tree-shaking is insufficient.

### `knotkit/scalar-sketch`

- **A bottom-k MinHash.** `minhash` keeps one minimum per hash function. Sketch-based influence maximization (Cohen et
  al., CIKM 2014) keeps the k smallest values of one hash for each node's combined reachability set, which merges by
  union and estimates set size directly. Trigger: an influence-maximization or coverage workload that measures it
  against reverse-reachable sampling.

### `knotkit/inverted-index`

- **A layout that grows between queries.** The index is built once, so a caller that adds records between queries
  rebuilds it. In [`problems/read-clustering`](./problems/read-clustering/README.md#benchmarks), rebuilding by doubling
  replays the index calls 2.7 to 2.8 times slower than a map of arrays, and keeps a copy of every record's keys. A map
  that stores a lone id inline holds 33% fewer bytes than a map of arrays at the same speed. 73.4% of that workload's
  keys hold one id. Trigger: a second workload that adds records between queries, which makes the mutable contract
  shared rather than one problem's.
- **A single-key visitor.** `postings(key)` allocates an iterator per lookup, which the read-clustering replay pays
  612,230 times. Trigger: a profile where that allocation shows, measured against `forEachAny([key], visit)`.

### `knotkit/bitset`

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

### `knotkit/graph`

- **Edge ids, `deleteVertex`, and stable vertex holes.** Deleting a vertex either renumbers every vertex above it or
  leaves a hole every result array must skip. Trigger: a caller that removes vertices from a long-lived graph and cannot
  rebuild it from `edges()`.
- **`weight(from, to)`.** It has no single answer once parallel edges exist; a visitor carries the weight of each copy.
  Trigger: a caller on a simple graph whose `forEachNeighbor` scan for one weight shows in a profile.
- **Bellman-Ford and a hop limit.** Trigger: a caller that needs negative weights from one source, or the cheapest route
  within `k` hops.
- **A\* with a heuristic.** Trigger: a caller whose grid or road search visits enough vertices for a heuristic to
  matter.
- **Strongly connected components, weak components, bridges, and articulation points.** `connectedComponents` rejects a
  directed graph rather than answering one of these silently. Trigger: a caller that needs one of them by name.
- **Minimum spanning tree.** Trigger: `problems/mst` adopting this package and measuring Prim or Kruskal over it.
- **Euler paths, bipartite checks, induced subgraphs, and a depth-first walk export.** Trigger: a caller that needs one
  of them; `topologicalOrder` already walks depth-first internally.
- **Rejecting a cycle-closing edge at insertion.** Trigger: a caller that must keep a mutable graph acyclic edge by
  edge.
- **A mutable matrix.** Growing an `n × n` matrix costs `O(n²)` per vertex. Trigger: a dense graph that must grow.
- **Bitset rows backed by `knotkit/bitset`, and a partitioned layout for many islands.** An isolated vertex costs packed
  rows 4 bytes and the adjacency list 12, or 24 directed. Trigger: a measured workload where either shows in a profile.
- **A raw-row accessor for hot loops outside the package.** Trigger: `problems/mst` measuring Prim over
  `forEachNeighbor` more than 10% slower than its own packed rows.
- **A JSON format and lazy tuple iteration over edges.** `edges()` columns are the inspectable projection. Trigger: a
  JSON-only consumer.

### `knotkit/cache`

- **Asynchronous lookup** (`getOrCompute`, shared in-flight lookups, failure-dependent expiry). It is asynchronous and
  belongs one layer above a synchronous `Cache`. Trigger: a caller that wraps `Cache` in a `Map<K, Promise<V>>` to
  deduplicate lookups.
- **TinyLFU or LFU admission.** Would reuse `knotkit/scalar-sketch` Count-Min. Trigger: a workload where `s3-fifo`
  measurably misses more than a frequency-admitted policy.
- **Per-entry expiry.** Source-compatible later as an optional third `set` argument. Trigger: a caller whose entries
  need different lifetimes in one cache.
- **Serialization.** Trigger: a caller that must warm a cache across processes.
- **Time-to-idle expiry.** It makes every read a write and collapses what `peek` promises. Trigger: a caller that cannot
  express session lifetime with `timeToLive`.
- **`resize`.** It moves every policy's queue targets mid-trace. Trigger: a caller that must shrink memory at runtime.
- **FIFO as a `kind`.** `sieve` dominates it on the pinned traces. Trigger: a measured trace where plain FIFO beats
  `sieve`.

### `knotkit/rate-limit`

- **Serialization.** Meter state stays in the closure, because a limit shared across processes needs the store's own
  atomic operation and a byte format does not provide one. Trigger: a caller whose limiter must survive a restart
  without forgiving every client, or one that reports state from a Durable Object.
- **`RateLimit` and `Retry-After` headers, and framework middleware.** The decision already carries `retryAfter`, so the
  header spelling belongs to the response layer rather than to the meter. Trigger: a caller wiring the same header
  mapping in a second server.
- **A fixed-memory arrival-time sketch for very many keys.** The table bounds how many keys it tracks, not how much
  state one key's log holds. Trigger: a deployment where `capacity` instants per client, at millions of clients, is the
  memory that hurts.
- **Reserving weight and reconciling it afterwards.** Every kind here spends on admission, so a request that fails after
  admission has already been charged. Trigger: a caller that must refund a failed request rather than let it count.

### `knotkit/deque`

- **Serialization.** Trigger: a caller that must persist or transfer a queue or window across processes.
- **`int32-array`, `uint32-array`, and `bigint64-array` layouts.** `float64-array` already holds every integer up to
  2^53 exactly; a narrower layout only halves memory. Trigger: a caller whose integer buffer exceeds its memory budget
  as `Float64Array`.
- **Shrinking after a burst.** Storage grows by doubling and only `clear` returns it to its starting size, as in Rust's
  `VecDeque` and Java's `ArrayDeque`. Trigger: a caller whose memory stays high after a burst it cannot `clear`.

### `knotkit/snapshot-set`

- **A persistent-trie (HAMT) layout as a second `kind`.** Trigger: a workload with many snapshots and heavy `valuesAt`
  use, or a need for history reclamation that falls out of garbage collection rather than an explicit API.
- **`release(snapshotId)` and history reclamation.** Without it, history never shrinks: memory grows monotonically with
  effective mutations for the structure's lifetime. Trigger: a long-lived structure where that unbounded growth becomes
  a real memory concern. Validity is already scoped to exactly the ids `createSnapshot()` returned, not any number in
  range, which keeps room for `release` to arrive later without a breaking change.
- **`sizeAt(id)`.** Derivable from `valuesAt` today at the same cost, so it is not exposed yet. A HAMT layout would make
  it O(1), so adding it now would let its complexity jump an order of magnitude on a later layout rather than staying
  stable.

### `knotkit/trie`

- **A prefix-presence query** ("does any stored key extend this prefix?"). Cheap to add to either layout, and distinct
  from `has`, which is exact. Trigger: a second caller that needs it; autocomplete-style consumers are the likely shape.
- **A cache-friendlier children layout** (sorted parallel arrays, or a double-array). Prototypes of both ran slower than
  `Map` children on the benchmark corpora, because string hashing in V8 is fast and fan-out is modest; the win, if any,
  is in memory density. Trigger: a memory-bound deployment where node count, not walk speed, is the limit.
- **Fuzzy or bounded-edit-distance matching.** A character-level concern, orthogonal to segment keys, and available in
  dedicated search packages. Trigger: a caller needing typo-tolerant slug resolution, which would justify its own
  package rather than a `kind` here.

### `knotkit/combinatorics`

- **Revolving-door order for combinations.** Consecutive k-subsets in the Gray-code order G(n, k) = 0·G(n − 1, k) ∪
  1·G(n − 1, k − 1)ᴿ differ by one item out and one in, so an objective that updates from a single swap never
  re-evaluates a whole subset. Start when a caller's objective has such an update and a profile shows the full
  re-evaluation after each lexicographic `nextCombination` step dominating.
- **Unchecked steps for solver loops.** `nextCombination`, `nextPermutation`, and `nextTuple` check their whole array on
  every call, a second O(m) pass for a solver loop that already does O(m) work per tuple. The exhaustive bit-width
  allocation search keeps its own odometer for that reason. Start when a profile of a second solver shows that check
  dominating its step.
- **Published accuracy comparison for log counts.** Compare log-factorials and log binomial coefficients where jStat or
  stdlib-js provides the same operation. Start when a caller is choosing a library for those counts.

### `knotkit/distribution`

- **Alias-table draws.** Start when a caller profile shows the O(log n) search in probability-table draws. Compare the
  draw rate and construction cost with the existing cumulative table.
- **Moments for custom distributions.** Start when a caller needs a moment and lacks a closed form.
- **Public special functions.** Start when a caller needs a kernel operation such as log-gamma or incomplete gamma
  independently of a distribution.
- **Published accuracy comparison for distributions.** Compare supported masses, densities, tails, and quantiles with
  jStat and stdlib-js when a caller is choosing among them.

### `knotkit/hypothesis-test`

- **Published accuracy comparison for p-values.** Compare p-values under matching null distributions and two-sided
  conventions where jStat or stdlib-js exposes the same test. Start when a caller is choosing a library for that test.

### `knotkit/sampling`

- **Statistical inclusion test for `reservoirSampler`.** Add a seeded inclusion-frequency check when the replacement
  rule changes.

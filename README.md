# Knotkit

[![GitHub Actions](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml/badge.svg?branch=main)](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
[![ESM only](https://img.shields.io/badge/module-ESM%20only-blue?style=flat-square)](#modules)

Knotkit is a collection of data structures, algorithms, and utilities written in TypeScript for browsers, Node.js 22.12
and later, and Bun. It ships as one ESM-only package, `knotkit`, that targets ES2023 and installs with no dependencies.
Every module is its own entrypoint, such as `knotkit/heap`, so a bundle carries only the modules it imports. The
collection grew out of the interactive, animated explanations published on [jkomyno.dev](https://jkomyno.dev).

Every package follows the same contract: a capability is a factory, a variant is a `kind`, a failure is a code,
nondeterminism is injected, and every claim has an address. A reader who has learned one package can predict the rest.

## Quick start

```bash
npm install knotkit
```

TypeScript consumers need TypeScript 5.x with `moduleResolution` set to `"bundler"` or `"nodenext"`. Subpath re-exports
resolve through hashed ESM chunks, which legacy `node10` resolution does not follow.

```ts
import { minPriorityQueue, numberOrder } from 'knotkit/heap'

const queue = minPriorityQueue(numberOrder, [
  [5, 'render'],
  [1, 'parse'],
  [3, 'layout'],
])

queue.updateKey(0, 'layout') // 'layout' climbs to the root in place
queue.pop() // 'layout'
queue.pop() // 'parse'
queue.size // 1
```

Every package README opens with an Install and a Use section like this one, then documents how to choose a layout, the
full API with complexities, save and restore, error codes, performance evidence, and how the structure works.

## Terminal demos

Run an example to see what an algorithm does, how the inputs change the result, and when the trade-off matters.

[![Terminal demo comparing exhaustive scoring and MinHash banding on 400 simulated documents, recovering 62 of 62 matches after scoring 77 of 79,800 pairs](./docs/media/near-duplicate-detection.png)](./docs/media/near-duplicate-detection.mp4)

On this [pinned fixture](./problems/near-duplicate-detection/README.md#benchmarks), MinHash banding scored **77 of
79,800 pairs** and recovered **all 62 reference matches** at Jaccard similarity ≥ 0.6.

From the repository root after `bun install`:

```bash
bun run demo:problem:near-duplicate-detection --no-input
bun run demo:problem:lsm-compaction --no-input
bun run demo:frequency-table
bun run demo
```

Ghostty, Kitty, and iTerm2 display the Matplotlib figure inline. Use `--text-plot` to draw with your terminal font.
Other color terminals use the text chart by default. The first chart sets up [mpl](https://github.com/ivarvong/mpl) with
Node.js 24+ and npm. Use `bun run demo --no-input` to list all commands. See the
[contributor guide](./CONTRIBUTING.md#terminal-demos-and-figures) for regenerating figures and recording a demo.

## Benchmark comparisons

The [benchmark gallery](./docs/benchmarks/README.md) compares Knotkit with native JavaScript and npm libraries on
matched workloads. Each figure shows elapsed time, the range across repeats, and the runtime and machine used.

[![Frequency table timings for prefix sums and point reads against a Uint32Array](./docs/benchmarks/frequency-table.png)](./docs/benchmarks/README.md#frequency-table)

## Modules

- [`knotkit/bitset`](./packages/bitset): Provides exact membership, cardinality, set algebra, and order statistics over
  unsigned 32-bit ids, in one flat bitmap or 65,536-id chunks
- [`knotkit/cache`](./packages/cache): Bounds an in-memory key-value store by entry count or total weight, with
  least-recently-used, SIEVE, S3-FIFO, or caller-supplied eviction and optional expiry
- [`knotkit/cas`](./packages/cas): Addresses wire-envelope artifacts by content hash and stores them through an injected
  backend
- [`knotkit/deque`](./packages/deque): Queues elements at both ends in O(1) amortized time, over array and Float64Array
  ring buffers, with an optional fixed capacity that turns the queue into a sliding window
- [`knotkit/disjoint-set`](./packages/disjoint-set): Tracks which elements belong to the same set, with dense-index,
  object, and struct-of-arrays layouts
- [`knotkit/errors`](./packages/errors): Provides the base error classes every Knotkit package throws from,
  discriminated by package, category, and cause
- [`knotkit/evolution`](./packages/evolution): Runs deterministic population evolution with index-based parent selection
  and immutable permutation operators
- [`knotkit/graph`](./packages/graph): Provides breadth-first search, Dijkstra, topological order, and connected
  components over integer-vertex graphs, stored as adjacency lists, compressed sparse rows, or an adjacency matrix
- [`knotkit/hash`](./packages/hash): Computes deterministic non-cryptographic XXH64 hashes, identical across browsers,
  Node.js, and Bun
- [`knotkit/heap`](./packages/heap): Provides binary and k-ary min/max heaps plus indexed priority queues, ordered by
  caller-supplied comparators
- [`knotkit/inverted-index`](./packages/inverted-index): Indexes records by exact keys and scans sorted record IDs for
  one key or the union of several, using packed posting lists
- [`knotkit/frequency-table`](./packages/frequency-table): Maintains exact counts, prefix sums, range sums, and rank
  selection over a fixed integer domain
- [`knotkit/ordered-map`](./packages/ordered-map): Stores keys in comparator order with indexed skip-list insertion,
  deletion, rank, selection, and range scans
- [`knotkit/prng`](./packages/prng): Generates seeded pseudorandom numbers and unbiased integers for reproducible
  simulations and tests
- [`knotkit/combinatorics`](./packages/combinatorics): Counts permutations, combinations, cycles, and set partitions
  exactly or in log space
- [`knotkit/distance`](./packages/distance): Compares vectors, probability distributions, and sets and exposes each
  rule’s mathematical guarantees
- [`knotkit/distribution`](./packages/distribution): Computes probabilities, quantiles, moments, and seeded draws for
  named and caller-defined distributions
- [`knotkit/hypothesis-test`](./packages/hypothesis-test): Computes goodness-of-fit and exact-test p-values for counts,
  samples, and contingency tables
- [`knotkit/sampling`](./packages/sampling): Draws unbiased subsets, pairs, shuffles, and weighted samples over injected
  randomness
- [`knotkit/scalar-sketch`](./packages/scalar-sketch): Provides reducible Bloom filter, HyperLogLog, Count-Min Sketch,
  and MinHash sketches over four scalar domains
- [`knotkit/sorted-merge`](./packages/sorted-merge): Lazily merges sorted iterables in comparator order, preserving
  duplicates and source order on ties
- [`knotkit/snapshot-set`](./packages/snapshot-set): Keeps every snapshot readable for the lifetime of the set, at O(1)
  mutation and snapshot cost
- [`knotkit/testing`](./packages/testing): Provides the layout sweeps, model oracles, and scripted sources that keep
  Knotkit's Vitest and fast-check suites uniform
- [`knotkit/trie`](./packages/trie): Resolves delimiter-separated token keys by longest prefix in a single walk
- [`knotkit/wire`](./packages/wire): Encodes bounded binary envelopes and element codecs for Knotkit structures

## Choosing a module

[`docs/CHOOSING.md`](./docs/CHOOSING.md) routes from a problem statement to a package, an entry point, and a layout. It
is the first thing to read when you know the problem and not the structure.

[`packages/capabilities.json`](./packages/capabilities.json) combines the machine-readable capability records for all
modules. It ships in the tarball so `node_modules/knotkit/capabilities.json` describes the installed version. The
harness-neutral [`knotkit-select` skill](./skills/knotkit-select) uses that index for API details and includes a
generated routing guide for choosing a module before installation.

## Problems

The `problems/` directory holds benchmarked solutions to concrete algorithmic problems. Most port an assignment or
project the author wrote as a university student; `word-ladder` ports Knuth's Stanford GraphBase, and `road-network` the
9th DIMACS Implementation Challenge road networks. The nearest-neighbor and read-clustering workloads use seeded
synthetic corpora, and budget allocation uses seeded synthetic instances shaped like the KONECT ratings its upstream
used. These packages consume `knotkit/*` through its public entrypoints and are private, never published, and never
built. They exist to measure the shipped structures inside a real workload rather than a micro-benchmark.

- [`problems/mst`](./problems/mst) solves the minimum spanning tree problem seven ways over the 68 graphs vendored from
  [`jkomyno/algorithms-hw1`](https://github.com/jkomyno/algorithms-hw1), injecting each `knotkit/heap` priority-queue
  layout into Prim and each `knotkit/disjoint-set` layout into Kruskal.
- [`problems/min-cut`](./problems/min-cut) solves global minimum cut with classic Karger and Karger–Stein over the 40
  graphs vendored from a pinned
  [`jkomyno/algorithms-hw3`](https://github.com/jkomyno/algorithms-hw3/tree/80d1368442196017615f0824db4503d8c35d7606)
  revision, with reproducible randomness and interchangeable disjoint-set layouts.
- [`problems/road-network`](./problems/road-network) answers seeded shortest-path queries over the Rome and New York
  networks from the [9th DIMACS Implementation Challenge](http://www.diag.uniroma1.it/~challenge9/), injecting each
  `knotkit/graph` storage layout into `dijkstra` and checking every distance against a hand-written baseline that shares
  no algorithm code with it.
- [`problems/tsp`](./problems/tsp) evolves Euclidean traveling-salesperson tours over 20 synthetic fixtures from a
  pinned
  [`jkomyno/combinatorial-optimization-tsp`](https://github.com/jkomyno/combinatorial-optimization-tsp/tree/76c13d207cb52e7a3d2dfb1a90d490deb38856d5)
  revision, using deterministic farthest insertion, injected policies, and independent exact oracles.
- [`problems/metric-tsp`](./problems/metric-tsp) solves metric traveling-salesperson instances exactly with Held-Karp
  and approximately with an MST walk and two insertion heuristics over the 13 TSPLIB instances vendored from a pinned
  [`jkomyno/algorithms-hw2`](https://github.com/jkomyno/algorithms-hw2/tree/5ff4cfda8cf1e23bb693034746938f545ac34952)
  revision, injecting each `knotkit/graph` storage layout into the tree walk and checking every tour against the
  library's known optimum.
- [`problems/word-ladder`](./problems/word-ladder) finds shortest word ladders, distance profiles, and connected
  components over the 5,757 five-letter words of Knuth's Stanford GraphBase, injecting the graph as an implicit
  adjacency that stores no edge or as one of the three stored `knotkit/graph` layouts.
- [`problems/nearest-neighbors`](./problems/nearest-neighbors) compares in-memory HNSW and IVF searches with exhaustive
  rankings on synthetic vectors and SIFT image descriptors. Its file-backed workload compares DiskANN, clustered
  IVF-Flat, and reranked IVF-PQ under a shared resident memory budget.
- [`problems/sliding-window-minimum`](./problems/sliding-window-minimum) compares rescanning a window with maintaining
  its leftmost minimum using the array and Float64 layouts of `knotkit/deque`.
- [`problems/sliding-window-median`](./problems/sliding-window-median) finds the lower median of each full window by
  sorting each window or maintaining a sorted array or indexed skip list as items enter and expire.
- [`problems/budget-allocation`](./problems/budget-allocation) maximizes a monotone DR-submodular budget allocation on
  the integer lattice, ported from
  [`jkomyno/lattice-submodular-maximization`](https://github.com/jkomyno/lattice-submodular-maximization/tree/e03c8bcc5fcf5bf79a6ae81f145757cf3fdff7cb),
  comparing full-scan greedy, lazy greedy over each `knotkit/heap` max-heap, and stochastic greedy against an enumerated
  optimum.
- [`problems/read-clustering`](./problems/read-clustering) clusters simulated long transcriptome reads with isONclust's
  greedy minimizer mapping, injecting four growing minimizer indexes, one rebuilt from `knotkit/inverted-index`, and
  checking every assignment against an independent string-based reference.
- [`problems/near-duplicate-detection`](./problems/near-duplicate-detection) finds repeated text chunks with MinHash
  banding and exact Jaccard verification, comparing candidate work and recall with an exhaustive baseline.
- [`problems/lsm-compaction`](./problems/lsm-compaction) replays identical writes, point lookups, and range scans
  through size-tiered and leveled compaction, counting bytes written and sorted runs searched.
- [`problems/diverse-subset-selection`](./problems/diverse-subset-selection) measures quality and topic coverage with
  greedy determinant selection, top scores, and uniform subsets. Tiny pools check the determinant-weighted sampling law
  and quantify the effect of importance correction.
- [`problems/speculative-decoding`](./problems/speculative-decoding) checks the exact sequence law of a sampler built on
  `knotkit/distribution` and measures when drafting reduces single-sequence CUDA decoding latency.
- [`problems/notification-replay`](./problems/notification-replay) bounds how many webhook deliveries a replay would
  create from per-topic summaries and checks the cap before streaming deliveries.

## Development

The repository uses Bun workspaces, Vitest, tsdown, oxfmt, oxlint, Changesets, and mise. Install
[mise](https://mise.jdx.dev/getting-started.html), then provision the pinned toolchain and dependencies:

```bash
mise trust
mise install
bun install --frozen-lockfile
```

Run the complete local verification suite with:

```bash
bun --bun run lint:ci
bun --bun run check:vocabulary
bun --bun run typecheck
bun --bun run test
bun --bun run build
bun --bun run check:capabilities
bun --bun run check:exports
bun --bun run check:packed
```

[CONTRIBUTING.md](./CONTRIBUTING.md) documents the remaining scripts, the checklists for adding a package or a problem,
and the error, testing, and documentation conventions. [`RELEASING.md`](./RELEASING.md) documents how versions are cut
and published.

## Design

[`AGENTS.md`](./AGENTS.md) compresses the repository rules for coding agents, and [`docs/design/`](./docs/design) holds
the reasoning behind them: the invariants every package keeps
([`agent-interface.md`](./docs/design/agent-interface.md)), the capability-record schema
([`capability-records.md`](./docs/design/capability-records.md)), and the closed naming vocabulary
([`vocabulary.md`](./docs/design/vocabulary.md)). [`docs/deferred-work.md`](./docs/deferred-work.md) lists what each
package has knowingly left undone and what evidence would justify doing it; [`FUTURE.md`](./FUTURE.md) lists the
structures the tree has not started, with the caller need each would answer.

## License

Knotkit is available under the [MIT License](./LICENSE).

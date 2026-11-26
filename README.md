# Knotkit

[![GitHub Actions](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml/badge.svg?branch=main)](https://github.com/jkomyno/knotkit/actions/workflows/ci.yaml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)
[![ESM only](https://img.shields.io/badge/module-ESM%20only-blue?style=flat-square)](#modules)

Fast data structures, probability distributions, and SciPy-verified statistical tests in one zero-dependency TypeScript
package. Knotkit runs in browsers, Node.js 22.12+, and Bun, so TypeScript developers can handle real algorithmic and
statistical workloads without reaching for Python, NumPy, or SciPy.

- **Statistical parity.** p-values are verified to `1e-9` against SciPy 1.15.3
  ([provenance](./packages/hypothesis-test/__tests__/fixtures/PROVENANCE.md)).
- **Measured speedups, with named baselines.** Bitset intersection cardinality is 528× faster than a manual `Set` loop,
  a 32-ID sorted-merge prefix is 408× faster than materialize-and-sort, an indexed priority queue key update is 272×
  faster than `heap-js` linear remove + push, and disjoint-set construction is 164× faster than a `Map` of `Set`s. These
  are algorithmic-class comparisons, not the same algorithm in faster code; native operations win some panels. See
  [the gallery](./docs/benchmarks/README.md#reading-the-baselines).
- **Formally verified.** 25 TLA+ models are replayed against the actual implementations
  ([`verification/`](./verification)).
- **Browser verified.** All 43 subpaths (33 modules and 10 `/wire` entrypoints) are smoke-tested in `Bun.WebView`.
- **Small and tree-shakable.** One ESM-only package targeting ES2023. Every module is its own entrypoint, such as
  `knotkit/heap`, so a bundle carries only the modules it imports.

Knotkit grew out of BSc and MSc computer science coursework, [`jkomyno/jkds`](https://github.com/jkomyno/jkds),
conference talks, and the interactive visual explainers on [jkomyno.dev](https://jkomyno.dev).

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

Clone the repository and install, then run from the repository root:

```bash
git clone https://github.com/jkomyno/knotkit.git && cd knotkit
bun install
bun run demo:problem:near-duplicate-detection --no-input
bun run demo:problem:lsm-compaction --no-input
bun run demo:frequency-table
bun run demo
```

Ghostty, Kitty, and iTerm2 display the Matplotlib figure inline. Use `--text-plot` to draw with your terminal font.
Other color terminals use the text chart by default. The first chart sets up [mpl](https://github.com/ivarvong/mpl) with
Node.js 24+ and npm. Use `bun run demo --no-input` to list all commands. See the
[contributor guide](./CONTRIBUTING.md#terminal-demos-and-figures) for regenerating figures and recording a demo.

## Figures that explain the algorithm

Every module and problem README carries figures drawn from its demo's default run, in the spirit of Edward Tufte's _The
Visual Display of Quantitative Information_: titles that state the finding, range frames that span only the data, direct
labels instead of legends, and the theory drawn beside the measurement.

[![Theoretical MinHash banding S-curves for 48 × 2, 24 × 3, and 16 × 4 bands against the 0.6 match threshold, the measured candidate share per similarity bin for 16 × 4, and the pairs each setting scores: 77, 101, 153, and 79,800 for every pair](./problems/near-duplicate-detection/figures/banding-tradeoff.png)](./problems/near-duplicate-detection/README.md#terminal-demo)

Each curve is the chance `1 − (1 − s^r)^b` that two documents at Jaccard similarity `s` share one of `b` bands of `r`
MinHash coordinates; the dots are what 400 pinned documents measured. Sixteen bands of four rows score 77 of 79,800
pairs and still find all 62 matches above 0.6.

[![Two panels on one 0–16 scale: draining a heap, the 4-ary heap makes 14.9 comparisons per pop against 9.7 for the binary heap at 2,048 items; decreasing a key, it makes 6.4 against 10.7](./packages/heap/figures/arity-trade-off.png)](./packages/heap/README.md)

The same comparator counts, one shared scale: a wider heap pays more per `pop` and less per `updateKey`, so the choice
of arity follows the workload's mix of the two.

## Benchmark comparisons

The [benchmark gallery](./docs/benchmarks/README.md) compares Knotkit with native JavaScript and npm libraries on
matched workloads. Each figure shows elapsed time, the range across repeats, and the runtime and machine used.

[![Sorted merge reading a 32-ID prefix across eight lists in 0.0055 ms, against 2.25 ms for materializing and sorting the full input](./docs/benchmarks/sorted-merge.png)](./docs/benchmarks/README.md#sorted-merge)

Above, a lazy sorted merge reads a 32-ID prefix 408× faster than the baseline that materializes and sorts every list.
The gallery also records the panels where native JavaScript wins.

## Modules

### Probability & statistics

- [`knotkit/distribution`](./packages/distribution): Computes probabilities, quantiles, moments, and seeded draws for
  named and caller-defined distributions
- [`knotkit/hypothesis-test`](./packages/hypothesis-test): Computes t-test, ANOVA, rank-test, goodness-of-fit, and
  exact-test p-values for counts, samples, and contingency tables
- [`knotkit/distance`](./packages/distance): Compares vectors, probability distributions, and sets and exposes each
  rule’s mathematical guarantees
- [`knotkit/combinatorics`](./packages/combinatorics): Counts permutations, combinations, cycles, and set partitions
  exactly or in log space

### Membership, sets & sketches

- [`knotkit/bitset`](./packages/bitset): Provides exact membership, cardinality, set algebra, and order statistics over
  unsigned 32-bit ids, in one flat bitmap or 65,536-id chunks
- [`knotkit/snapshot-set`](./packages/snapshot-set): Keeps every snapshot readable for the lifetime of the set, at O(1)
  mutation and snapshot cost
- [`knotkit/scalar-sketch`](./packages/scalar-sketch): Provides reducible Bloom filter, HyperLogLog, Count-Min Sketch,
  and MinHash sketches over four scalar domains
- [`knotkit/static-filter`](./packages/static-filter): Builds immutable Binary Fuse membership filters over a known set
  of byte keys, with no false negatives and fewer bytes than a Bloom filter at the same false-positive rate
- [`knotkit/trie`](./packages/trie): Resolves delimiter-separated token keys by longest prefix in a single walk

### Ordering, queues & caches

- [`knotkit/heap`](./packages/heap): Provides binary and k-ary min/max heaps plus indexed priority queues, ordered by
  caller-supplied comparators
- [`knotkit/deque`](./packages/deque): Queues elements at both ends in O(1) amortized time, over array and Float64Array
  ring buffers, with an optional fixed capacity that turns the queue into a sliding window
- [`knotkit/ordered-map`](./packages/ordered-map): Stores keys in comparator order with insertion, deletion, rank,
  selection, ceiling, floor, and range scans in either direction, as a B-tree or an indexed skip list
- [`knotkit/frequency-table`](./packages/frequency-table): Maintains exact counts, prefix sums, range sums, and rank
  selection over a fixed integer domain
- [`knotkit/sorted-merge`](./packages/sorted-merge): Lazily merges sorted iterables in comparator order, preserving
  duplicates and source order on ties
- [`knotkit/sorted-block`](./packages/sorted-block): Packs byte-keyed entries, given in ascending key order, into one
  immutable prefix-compressed block with point reads, seeks, and range scans
- [`knotkit/interval-index`](./packages/interval-index): Indexes closed intervals over a caller-supplied order and finds
  every interval that holds a point or overlaps a range
- [`knotkit/key-encoding`](./packages/key-encoding): Encodes integers, doubles, byte strings, strings, and tuples of
  them as byte keys whose unsigned byte order matches the values' order
- [`knotkit/cache`](./packages/cache): Bounds an in-memory key-value store by entry count or total weight, with
  least-recently-used, SIEVE, S3-FIFO, or caller-supplied eviction and optional expiry
- [`knotkit/rate-limit`](./packages/rate-limit): Limits each client's request weight by a fixed window, a sliding
  window, or a token bucket, returning the least whole millisecond a denial must wait

### Graphs, search & hashing

- [`knotkit/graph`](./packages/graph): Provides breadth-first search, Dijkstra, topological order, and connected
  components over integer-vertex graphs, stored as adjacency lists, compressed sparse rows, or an adjacency matrix
- [`knotkit/e-graph`](./packages/e-graph): Propagates equalities through expressions and extracts a minimum-cost
  equivalent expression
- [`knotkit/disjoint-set`](./packages/disjoint-set): Tracks which elements belong to the same set, with dense-index,
  object, and struct-of-arrays layouts
- [`knotkit/inverted-index`](./packages/inverted-index): Indexes records by exact keys and scans sorted record IDs for
  one key or the union of several, using packed posting lists
- [`knotkit/term-index`](./packages/term-index): Indexes tokenized documents with exact term counts and ranks matching
  document IDs by BM25
- [`knotkit/prefix-index`](./packages/prefix-index): Enumerates a bounded number of distinct strings that start with a
  prefix in UTF-16 order
- [`knotkit/hash`](./packages/hash): Computes deterministic non-cryptographic XXH64 hashes, identical across browsers,
  Node.js, and Bun

### Randomness & optimization

- [`knotkit/prng`](./packages/prng): Generates seeded pseudorandom numbers and unbiased integers for reproducible
  simulations and tests
- [`knotkit/sampling`](./packages/sampling): Draws unbiased subsets, pairs, shuffles, and weighted samples over injected
  randomness
- [`knotkit/evolution`](./packages/evolution): Runs deterministic population evolution with index-based parent selection
  and immutable permutation operators

### Serialization, errors, and contributor tooling

Supporting modules, separate from the domain modules above.

- [`knotkit/errors`](./packages/errors): Provides the base error classes every Knotkit package throws from,
  discriminated by package, category, and cause
- [`knotkit/wire`](./packages/wire): Encodes bounded binary envelopes and element codecs for Knotkit structures
- [`knotkit/cas`](./packages/cas): Addresses wire-envelope artifacts by content hash and stores them through an injected
  backend
- [`knotkit/testing`](./packages/testing): Provides the layout sweeps, model oracles, and scripted sources that keep
  Knotkit's Vitest and fast-check suites uniform

## Verification & Research

- [`verification/`](./verification) holds 25 TLA+ models, replayed against the real implementations.
- [`problems/speculative-decoding/docs/RESULTS.md`](./problems/speculative-decoding/docs/RESULTS.md) reports a 39.1%
  paired-latency reduction (95% CI 36.1–42.0%) on one NVIDIA A10, with 50 of 50 held-out continuations token-identical
  to the target-only output. The target is a 260K-parameter TinyStories model and the n-gram draft costs no forward
  pass. With Qwen2.5-0.5B drafting for Qwen2.5-1.5B, latency was 37.4% higher than the target alone.
- [`docs/evaluations/interface-tax/0.1.0/c379140dadb0/report.md`](./docs/evaluations/interface-tax/0.1.0/c379140dadb0/report.md)
  is an openly audited same-algorithm interface-tax study, including the losses.

## Choosing a module

[`docs/CHOOSING.md`](./docs/CHOOSING.md) routes from a problem statement to a package, an entry point, and a layout. It
is the first thing to read when you know the problem and not the structure.

[`packages/capabilities.json`](./packages/capabilities.json) combines the machine-readable capability records for all
modules. It ships in the tarball so `node_modules/knotkit/capabilities.json` describes the installed version. The
harness-neutral [`knotkit-select` skill](./skills/knotkit-select) uses that index for API details and includes a
generated routing guide for choosing a module before installation.

## Problems

The `problems/` directory holds 19 benchmarked solutions to concrete algorithmic problems. Most port an assignment or
project the author wrote as a university student. They consume `knotkit/*` through public entrypoints, are private, and
exist to measure the shipped structures inside a real workload rather than a micro-benchmark. Figures are historical,
from one machine each.

| Problem                                                           | Result                                                                                                    |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [`speculative-decoding`](./problems/speculative-decoding)         | 39.1% lower paired latency for a toy 260K target with a zero-cost draft; Qwen 0.5B/1.5B was 37.4% slower  |
| [`nearest-neighbors`](./problems/nearest-neighbors)               | On SIFT10K, HNSW reaches 99.4% held-out recall@10 at 0.21 ms p95, against 1.5 ms for exhaustive search    |
| [`near-duplicate-detection`](./problems/near-duplicate-detection) | MinHash banding scores 77 of 79,800 pairs and recovers all 62 reference matches                           |
| [`mst`](./problems/mst)                                           | At 100,000 vertices, Kruskal over the `indexed` disjoint set takes 31.31 ms against 46.58 ms for `object` |
| [`sliding-window-median`](./problems/sliding-window-median)       | Width 128, random input: sorting each window takes 147.19 ms, a sorted array 4.04 ms                      |
| [`road-network`](./problems/road-network)                         | Shortest paths on the 9th DIMACS Rome and New York networks, checked against a hand-written baseline      |

See [`problems/README.md`](./problems/README.md) for all 19.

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

## Design contract

Every package follows the same contract: a capability is a factory, a variant is a `kind`, a failure is a code,
nondeterminism is injected, and every claim has an address. A reader who has learned one package can predict the rest.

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

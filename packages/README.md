# knotkit

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](./LICENSE)

Fast data structures, probability distributions, and SciPy-verified statistical tests in one zero-dependency TypeScript
package. Knotkit runs in browsers, Node.js 22.12+, and Bun, so TypeScript developers can handle real algorithmic and
statistical workloads without reaching for Python, NumPy, or SciPy.

- **Statistical parity.** p-values are verified to `1e-9` against SciPy 1.15.3
  ([provenance](https://github.com/jkomyno/knotkit/blob/main/packages/hypothesis-test/__tests__/fixtures/PROVENANCE.md)).
- **Measured speedups, with named baselines.** Bitset intersection cardinality is 528× faster than a manual `Set` loop,
  a 32-ID sorted-merge prefix is 408× faster than materialize-and-sort, an indexed priority queue key update is 272×
  faster than `heap-js` linear remove + push, and disjoint-set construction is 164× faster than a `Map` of `Set`s. These
  are algorithmic-class comparisons; native operations win some panels. See
  [the benchmark gallery](https://github.com/jkomyno/knotkit/blob/main/evidence/benchmarks/README.md#reading-the-baselines).
- **Formally verified.** 25 TLA+ models are replayed against the actual implementations
  ([`verification/`](https://github.com/jkomyno/knotkit/blob/main/verification)).
- **Browser verified.** All 43 subpaths (33 modules and 10 `/wire` entrypoints) are smoke-tested in `Bun.WebView`.
- **Small and tree-shakable.** One ESM-only package. Every module is its own entrypoint, so a bundle carries only the
  modules it imports.

Knotkit grew out of BSc and MSc computer science coursework, [`jkomyno/jkds`](https://github.com/jkomyno/jkds),
conference talks, and the interactive visual explainers on [jkomyno.dev](https://jkomyno.dev).

## Install

```bash
npm install knotkit
```

TypeScript consumers need TypeScript 5.x with `moduleResolution` set to `"bundler"` or `"nodenext"`. Subpath re-exports
resolve through hashed ESM chunks, which legacy `node10` resolution does not follow.

## Use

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

A module that serializes ships that half from its own `/wire` subpath, such as `knotkit/heap/wire`, so the main
entrypoint never loads a parser. There is no root entrypoint: import a module by its subpath.

## Modules

<!-- Generated from the capability records. Run `bun run capabilities:build` to update. -->

### Collections

- [`knotkit/bitset`](./bitset/README.md): Provides exact membership, cardinality, set algebra, and order statistics over
  unsigned 32-bit ids, in one flat bitmap or 65,536-id chunks
- [`knotkit/cache`](./cache/README.md): Bounds an in-memory key-value store by entry count or total weight, with
  least-recently-used, SIEVE, S3-FIFO, or caller-supplied eviction and optional expiry
- [`knotkit/deque`](./deque/README.md): Queues elements at both ends in O(1) amortized time, over array and Float64Array
  ring buffers, with an optional fixed capacity that turns the queue into a sliding window
- [`knotkit/disjoint-set`](./disjoint-set/README.md): Tracks which elements belong to the same set, with dense-index,
  object, and struct-of-arrays layouts
- [`knotkit/frequency-table`](./frequency-table/README.md): Maintains exact counts, prefix sums, range sums, and rank
  selection over a fixed integer domain
- [`knotkit/heap`](./heap/README.md): Provides binary and k-ary min/max heaps plus indexed priority queues, ordered by
  caller-supplied comparators
- [`knotkit/interval-index`](./interval-index/README.md): Indexes closed intervals over a caller-supplied order and
  finds every interval that holds a point or overlaps a range
- [`knotkit/ordered-map`](./ordered-map/README.md): Stores keys in comparator order with insertion, deletion, rank,
  selection, ceiling, floor, and range scans in either direction, as a B-tree or an indexed skip list
- [`knotkit/rate-limit`](./rate-limit/README.md): Limits each client's request weight by a fixed window, a sliding
  window, or a token bucket, returning the least whole millisecond a denial must wait
- [`knotkit/snapshot-set`](./snapshot-set/README.md): Keeps every snapshot readable for the lifetime of the set, at O(1)
  mutation and snapshot cost
- [`knotkit/sorted-block`](./sorted-block/README.md): Packs byte-keyed entries, given in ascending key order, into one
  immutable prefix-compressed block with point reads, seeks, and range scans
- [`knotkit/sorted-merge`](./sorted-merge/README.md): Lazily merges sorted iterables in comparator order, preserving
  duplicates and source order on ties

### Search and text

- [`knotkit/inverted-index`](./inverted-index/README.md): Indexes records by exact keys and scans sorted record IDs for
  one key or the union of several, using packed posting lists
- [`knotkit/prefix-index`](./prefix-index/README.md): Enumerates a bounded number of distinct strings that start with a
  prefix in UTF-16 order
- [`knotkit/term-index`](./term-index/README.md): Indexes tokenized documents with exact term counts and ranks matching
  document IDs by BM25
- [`knotkit/trie`](./trie/README.md): Resolves delimiter-separated token keys by longest prefix in a single walk

### Graphs and optimization

- [`knotkit/combinatorics`](./combinatorics/README.md): Counts permutations, combinations, cycles, and set partitions
  exactly or in log space, and steps through combinations, permutations, and Cartesian products in order
- [`knotkit/e-graph`](./e-graph/README.md): Propagates equalities through expressions and extracts a minimum-cost
  equivalent expression
- [`knotkit/evolution`](./evolution/README.md): Runs deterministic population evolution with index-based parent
  selection and immutable permutation operators
- [`knotkit/fixpoint`](./fixpoint/README.md): Solves the least fixed point of monotone equations with declared
  dependencies, including cycles, within an evaluation budget
- [`knotkit/graph`](./graph/README.md): Provides breadth-first search, Dijkstra, topological order, and connected
  components over integer-vertex graphs, stored as adjacency lists, compressed sparse rows, or an adjacency matrix

### Randomness and statistics

- [`knotkit/distance`](./distance/README.md): Compares vectors, probability distributions, sets, and strings and exposes
  each rule’s mathematical guarantees
- [`knotkit/distribution`](./distribution/README.md): Computes probabilities, quantiles, moments, and seeded draws for
  named and caller-defined distributions
- [`knotkit/hypothesis-test`](./hypothesis-test/README.md): Computes t-test, ANOVA, rank-test, goodness-of-fit, and
  exact-test p-values for counts, samples, and contingency tables
- [`knotkit/prng`](./prng/README.md): Generates seeded pseudorandom numbers and unbiased integers for reproducible
  simulations and tests
- [`knotkit/sampling`](./sampling/README.md): Draws unbiased subsets, pairs, shuffles, and weighted samples over
  injected randomness
- [`knotkit/scalar-sketch`](./scalar-sketch/README.md): Provides reducible Bloom filter, HyperLogLog, Count-Min Sketch,
  and MinHash sketches over four scalar domains
- [`knotkit/static-filter`](./static-filter/README.md): Builds immutable Binary Fuse membership filters over a known set
  of byte keys, with no false negatives and fewer bytes than a Bloom filter at the same false-positive rate

### Serialization and utilities

- [`knotkit/cas`](./cas/README.md): Addresses wire-envelope artifacts by content hash and stores them through an
  injected backend
- [`knotkit/errors`](./errors/README.md): Provides the base error classes every Knotkit package throws from,
  discriminated by package, category, and cause
- [`knotkit/hash`](./hash/README.md): Computes deterministic non-cryptographic XXH64 hashes, identical across browsers,
  Node.js, and Bun
- [`knotkit/key-encoding`](./key-encoding/README.md): Encodes integers, doubles, byte strings, strings, and tuples of
  them as byte keys whose unsigned byte order matches the values' order
- [`knotkit/wire`](./wire/README.md): Encodes bounded binary envelopes and element codecs for Knotkit structures

<!-- End of generated module list. -->

Each module's README documents how to choose a layout, the full API with complexities, save and restore, error codes,
performance evidence, and how the structure works.

## Choose a module

[`capabilities.json`](./capabilities.json) holds one machine-readable record per module: what it solves, what it is not
for, its factories, kinds, error codes, and benchmark evidence. It ships in the tarball, so
`node_modules/knotkit/capabilities.json` always describes the installed version.
[Choose a module](https://knotkit.jkomyno.dev/choosing/) maps a task to a module.

## License

[MIT](./LICENSE). The `/wire` entrypoints inline Zod Mini; see [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

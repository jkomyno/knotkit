# Choosing a Knotkit module

Start here when you know the problem and not the structure. Every row routes to one package. A package that ships more
than one layout discriminates between them in its README under `Choose an implementation`.

This file is the tier-0 answer described in [`docs/design/agent-interface.md`](./design/agent-interface.md). It routes
and does not explain. If a row does not fit, the closest row's package README will name where to go instead.

## Router

| You need to…                                                                                             | Use                                                      | Entry point                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| test membership, count, and combine sets of non-negative integer ids, or read one by order               | [`knotkit/bitset`](../packages/bitset)                   | `roaringBitset`, `denseBitset`                                                                                                                                                                                                                                                 |
| read a sorted prefix or merge several already-sorted iterables                                           | [`knotkit/sorted-merge`](../packages/sorted-merge)       | `mergeSorted`, `mergeSortedAsync`                                                                                                                                                                                                                                              |
| find the records carrying a tag, or visit records carrying any of several tags once in input order       | [`knotkit/inverted-index`][inverted-index]               | `invertedIndex`                                                                                                                                                                                                                                                                |
| find and rank documents matching exact tokens, or inspect term counts and document lengths               | [`knotkit/term-index`](../packages/term-index)           | `termIndex`                                                                                                                                                                                                                                                                    |
| enumerate up to a fixed number of strings beginning with a prefix                                        | [`knotkit/prefix-index`](../packages/prefix-index)       | `prefixIndex`                                                                                                                                                                                                                                                                  |
| sum changing frequencies over a bounded integer range or select a key by cumulative count                | [`knotkit/frequency-table`][frequency-table]             | `fenwickFrequencyTable`, `flatFrequencyTable`                                                                                                                                                                                                                                  |
| select the k-th key, count keys up to a bound, or scan sorted key-value pairs as keys change             | [`knotkit/ordered-map`](../packages/ordered-map)         | `indexedSkipListOrderedMap`                                                                                                                                                                                                                                                    |
| repeatedly take the smallest or largest item from a changing collection                                  | [`knotkit/heap`](../packages/heap)                       | `minBinaryHeap`, `maxBinaryHeap`                                                                                                                                                                                                                                               |
| run Dijkstra, Prim, or A\* with decrease-key on a keyed queue                                            | [`knotkit/heap`](../packages/heap)                       | `minPriorityQueue`                                                                                                                                                                                                                                                             |
| propagate equality through expressions and choose a minimum-cost form                                    | [`knotkit/e-graph`](../packages/e-graph)                 | `eGraph`                                                                                                                                                                                                                                                                       |
| track which elements are connected, and merge groups                                                     | [`knotkit/disjoint-set`](../packages/disjoint-set)       | `indexedDisjointSet`                                                                                                                                                                                                                                                           |
| find the fewest hops or the cheapest route, order tasks by their dependencies, or count connected pieces | [`knotkit/graph`](../packages/graph)                     | `compressedSparseRowGraph`, `breadthFirstSearch`, `dijkstra`                                                                                                                                                                                                                   |
| walk a grid of cells as a graph without storing it                                                       | [`knotkit/graph`](../packages/graph)                     | `gridAdjacency`                                                                                                                                                                                                                                                                |
| resolve a delimiter-separated key by its longest matching prefix                                         | [`knotkit/trie`](../packages/trie)                       | `uncompressedSegmentedTrie`                                                                                                                                                                                                                                                    |
| pack sorted byte-keyed entries into one compact immutable block with seeks and range scans               | [`knotkit/sorted-block`](../packages/sorted-block)       | `restartPointSortedBlock`                                                                                                                                                                                                                                                      |
| find every stored range that holds a key or overlaps a range, such as SSTable fence pointers             | [`knotkit/interval-index`](../packages/interval-index)   | `augmentedRedBlackIntervalIndex`, `sortedArrayIntervalIndex`                                                                                                                                                                                                                   |
| read a set as it was at an earlier point, while it keeps changing                                        | [`knotkit/snapshot-set`](../packages/snapshot-set)       | `snapshotSet`                                                                                                                                                                                                                                                                  |
| test membership over a huge set in bounded memory, tolerating false positives                            | [`knotkit/scalar-sketch`](../packages/scalar-sketch)     | `*SplitBlockBloomFilter`                                                                                                                                                                                                                                                       |
| test membership in a fixed key set known before the first query, in the fewest bytes                     | [`knotkit/static-filter`](../packages/static-filter)     | `binaryFuse8StaticFilter`, `binaryFuse16StaticFilter`                                                                                                                                                                                                                          |
| count distinct values in bounded memory                                                                  | [`knotkit/scalar-sketch`](../packages/scalar-sketch)     | `*HyperLogLog`                                                                                                                                                                                                                                                                 |
| estimate how often values occur in a stream, in bounded memory                                           | [`knotkit/scalar-sketch`](../packages/scalar-sketch)     | `*CountMinSketch`                                                                                                                                                                                                                                                              |
| estimate how similar two large sets are                                                                  | [`knotkit/scalar-sketch`](../packages/scalar-sketch)     | `*MinHash`                                                                                                                                                                                                                                                                     |
| draw random items, pairs, subsets, or shuffles without bias                                              | [`knotkit/sampling`](../packages/sampling)               | `shuffled`, `sampleIndices`                                                                                                                                                                                                                                                    |
| draw by weight, with or without replacement                                                              | [`knotkit/sampling`](../packages/sampling)               | `weightedChoice`, `weightedSample`                                                                                                                                                                                                                                             |
| keep a uniform sample of a stream whose length you do not know                                           | [`knotkit/sampling`](../packages/sampling)               | `reservoirSampler`                                                                                                                                                                                                                                                             |
| reproduce a random result exactly, in a browser, Node.js, and Bun                                        | [`knotkit/prng`](../packages/prng)                       | `splitmix32`, `xoroshiro128StarStar`                                                                                                                                                                                                                                           |
| compare vectors, probability distributions, or exact set overlap                                         | [`knotkit/distance`](../packages/distance)               | `euclideanDistance`, `kullbackLeiblerDivergence`, `jaccardDistance`, `DISTANCE_RULES`                                                                                                                                                                                          |
| find the largest difference in event probability between two aligned probability vectors                 | [`knotkit/distance`](../packages/distance)               | `totalVariationDistance`                                                                                                                                                                                                                                                       |
| find a Poisson CDF, a count probability, or draw from a discrete distribution                            | [`knotkit/distribution`](../packages/distribution)       | `poissonDistribution`, `binomialDistribution`, `geometricDistribution`, `hypergeometricDistribution`                                                                                                                                                                           |
| find a beta quantile, normal tail, or draw from a named continuous distribution                          | [`knotkit/distribution`](../packages/distribution)       | `betaDistribution`, `normalDistribution`, `gammaDistribution`, `__CONTINUOUS_DISTRIBUTION_LAYOUTS`                                                                                                                                                                             |
| draw from a probability table or invert a caller-defined CDF                                             | [`knotkit/distribution`](../packages/distribution)       | `probabilityTableDistribution`, `customDiscreteDistribution`, `customContinuousDistribution`                                                                                                                                                                                   |
| find a t-test, ANOVA, rank-test, chi-square, or exact count p-value, or compare sample distributions     | [`knotkit/hypothesis-test`](../packages/hypothesis-test) | `chiSquaredGoodnessOfFitTest`, `kolmogorovSmirnovTest`, `twoSampleKolmogorovSmirnovTest`, `oneSampleTTest`, `twoSampleTTest`, `welchTTest`, `pairedTTest`, `oneWayAnova`, `mannWhitneyUTest`, `wilcoxonSignedRankTest`, `kruskalWallisTest`, `binomialTest`, `fisherExactTest` |
| compute factorials, combinations, Stirling numbers, or Bell numbers exactly or in log space              | [`knotkit/combinatorics`](../packages/combinatorics)     | `factorial`, `binomialCoefficient`, `stirlingFirstKind`, `stirlingSecondKind`, `bellNumber`                                                                                                                                                                                    |
| hash values identically across runtimes, without cryptographic guarantees                                | [`knotkit/hash`](../packages/hash)                       | `xxh64`                                                                                                                                                                                                                                                                        |
| build byte keys that sort like their values, including composite and descending fields                   | [`knotkit/key-encoding`](../packages/key-encoding)       | `encodeKeyTuple`, `compareBytes`, `bytesPrefixEnd`                                                                                                                                                                                                                             |
| search a large combinatorial space when exact optimization is out of reach                               | [`knotkit/evolution`](../packages/evolution)             | `evolution`                                                                                                                                                                                                                                                                    |
| branch on a Knotkit failure structurally                                                                 | [`knotkit/errors`](../packages/errors)                   | `KnotkitError`                                                                                                                                                                                                                                                                 |
| sweep every layout of a structure in one suite                                                           | [`knotkit/testing`](../packages/testing)                 | `layoutRows`                                                                                                                                                                                                                                                                   |
| encode a bounded binary envelope inside a structure package                                              | [`knotkit/wire`](../packages/wire)                       | `serializeEnvelope`                                                                                                                                                                                                                                                            |
| store serialized artifacts once and prove what a key returns                                             | [`knotkit/cas`](../packages/cas)                         | `contentAddressedStore`                                                                                                                                                                                                                                                        |
| bound an in-memory store by entry count or total weight, evicting what traffic stops using               | [`knotkit/cache`](../packages/cache)                     | `leastRecentlyUsedCache`, `sieveCache`, `s3FifoCache`                                                                                                                                                                                                                          |
| limit one client's request weight and get the least wait a denial must observe                           | [`knotkit/rate-limit`](../packages/rate-limit)           | `fixedWindowRateLimiter`, `slidingWindowLogRateLimiter`, `slidingWindowCounterRateLimiter`, `tokenBucketRateLimiter`                                                                                                                                                           |
| limit many clients under a fixed bound on how many clients you track                                     | [`knotkit/rate-limit`](../packages/rate-limit)           | `keyedRateLimitTable`                                                                                                                                                                                                                                                          |
| keep a queue you add to and take from at both ends, or a sliding window over a stream                    | [`knotkit/deque`](../packages/deque)                     | `arrayDeque`, `float64ArrayDeque`                                                                                                                                                                                                                                              |

[frequency-table]: ../packages/frequency-table
[inverted-index]: ../packages/inverted-index

### Not here

| You need to…                                                                  | Use instead                                                                                   |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| sort a fixed array once                                                       | `Array.prototype.sort` with a comparator                                                      |
| an exact set or map with no snapshots                                         | `Set`, `Map`                                                                                  |
| a boolean flag per vertex you already index by number                         | a pre-sized `Uint8Array`; a bitset only pays once you need cardinality, order, or set algebra |
| exact counts you can afford to store                                          | `Map<K, number>` — reach for a sketch at memory limits                                        |
| cryptographic hashing, signing, or password work                              | `crypto.subtle` — `knotkit/hash` is non-cryptographic                                         |
| a string-keyed graph with attributes on nodes and edges, or flow and matching | graphology, or Effect's `Graph` module                                                        |
| a forward-only queue whose maximum size you know                              | a pre-sized typed array with head and tail cursors                                            |

## Discriminating within a package

### Ordering — `knotkit/heap`

| Situation                                                      | Choose                                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| you only push and pop values                                   | `minBinaryHeap` / `maxBinaryHeap`                                                            |
| you must lower a key already in the queue (Dijkstra, Prim)     | `minPriorityQueue` / `maxPriorityQueue`                                                      |
| decrease-key outnumbers pop, and the queue is large            | `minKPriorityQueue(4, …)` — flatter tree, fewer sift-down levels, more comparisons per level |
| you need an ordering other than natural number or string order | build it with `makeOrder`, `mapInputOrder`, `reverseOrder`                                   |

Every heap and queue takes its `Order` as a parameter. That is invariant 4: the ordering is injected, never inferred.

### Connectivity — `knotkit/disjoint-set`

| Situation                                                   | Choose                                                               |
| ----------------------------------------------------------- | -------------------------------------------------------------------- |
| elements are already the dense range `0 … n - 1`            | `indexedDisjointSet`                                                 |
| elements are arbitrary values, and the set grows as you go  | `objectDisjointSet`                                                  |
| elements are arbitrary but the working set is large and hot | `structOfArraysDisjointSet` — parallel typed arrays, better locality |

### Graphs — `knotkit/graph`

Pick the layout on two facts you have: whether edges arrive after construction, and how dense the graph is.

| Situation                                                                       | Choose                            |
| ------------------------------------------------------------------------------- | --------------------------------- |
| the edge set is known when you build the graph                                  | `compressedSparseRowGraph`        |
| edges or vertices arrive after construction                                     | `adjacencyListGraph`              |
| no pair repeats, at least 5% of vertex pairs are edges, and you probe `hasEdge` | `adjacencyMatrixGraph`            |
| the graph is a board of cells                                                   | `gridAdjacency`, no stored layout |

Every algorithm but `floydWarshall` takes any `Adjacency`: `breadthFirstSearch` for fewest hops, `dijkstra` for the
cheapest route with non-negative costs, `topologicalOrder` for a build order or the cycle that prevents one, and
`connectedComponents` for undirected pieces. `floydWarshall` runs on every layout and allocates its own `8n²`-byte
distance matrix, so an all-pairs question does not pick the layout: pick the layout by the rows above. Vertices are
dense integers; intern string keys with a `Map` first.

### Id membership — `knotkit/bitset`

Pick on two facts you have: whether you can name the largest id, and how much of that range holds an id.

| Situation                                                                                 | Choose          |
| ----------------------------------------------------------------------------------------- | --------------- |
| the largest id is unknown, or fewer than one id in 64 of the range you can name holds one | `roaringBitset` |
| the largest id is known, and per-id `has`/`add` traffic dominates the operation mix       | `denseBitset`   |

A range that a `dense` bitset is asked to span is a range it pays for, so one far id is the case `roaring` exists for.

### Prefix resolution — `knotkit/trie`

| Situation                                           | Choose                      |
| --------------------------------------------------- | --------------------------- |
| keys are inserted and looked up in a mixed workload | `uncompressedSegmentedTrie` |
| the key set is mostly static and memory matters     | `compressedSegmentedTrie`   |

### Sketches — `knotkit/scalar-sketch`

Pick the family by the question, then the factory by the scalar domain. Every family ships `string`, `Uint8Array`,
`uint32`, and `uint64` factories; numeric factories reject values outside their stated domain.

| Question                                | Family                   | Error direction                             |
| --------------------------------------- | ------------------------ | ------------------------------------------- |
| "have I seen this before?"              | split-block Bloom filter | false positives only, never false negatives |
| "how many distinct things have I seen?" | HyperLogLog              | relative error set by precision             |
| "how often did I see this?"             | Count-Min Sketch         | overestimates only                          |
| "how much do these two sets overlap?"   | MinHash                  | two-sided, set by signature size            |

| Domain                   | Factory prefix |
| ------------------------ | -------------- |
| `string`                 | `string*`      |
| `Uint8Array`             | `bytes*`       |
| unsigned 32-bit `number` | `uint32*`      |
| unsigned 64-bit `bigint` | `uint64*`      |

Sketches merge only with a compatible identity — same kind, scalar, dimensions, hash, and seed. Merging is checked, not
assumed; a mismatch throws rather than producing a quietly wrong estimate.

### Random draws — `knotkit/sampling`

Every function takes a `RandomSource` as its first parameter. Supply one from `knotkit/prng` for reproducibility, or
`Math.random` when reproducibility does not matter.

| Situation                                                  | Choose                                |
| ---------------------------------------------------------- | ------------------------------------- |
| shuffle a whole array                                      | `shuffled`                            |
| take `k` distinct positions out of `n`                     | `sampleIndices`                       |
| take two distinct positions, optionally under a constraint | `samplePair`, `sampleConstrainedPair` |
| take one index proportional to weight, with replacement    | `weightedChoice`                      |
| take `k` distinct indices proportional to weight           | `weightedSample`                      |
| the weights underflow or overflow as plain numbers         | `weightedSampleFromLogWeights`        |
| sample a stream whose length is unknown, in one pass       | `reservoirSampler`                    |

### Reproducible randomness — `knotkit/prng`

| Situation                                               | Choose                 |
| ------------------------------------------------------- | ---------------------- |
| you need one seeded stream of 32-bit draws              | `splitmix32`           |
| you need a longer period and better statistical quality | `xoroshiro128StarStar` |
| you need an unbiased integer below a bound              | `uniformInt`           |
| the bound exceeds 2^32                                  | `uniformInt64`         |

Match the sampler to the generator's draw width: `uniformInt` for 32-bit sources, `uniformInt64` for 64-bit ones.

### Search — `knotkit/evolution`

Reach for `evolution` only when the space is too large to enumerate and no exact method applies. It selects parents by
index (`tournamentSelection`, `rankSelection`) and recombines with immutable permutation operators (`orderCrossover`,
`swapMutation`, `inversionMutation`, `rotateLeftMutation`, `rotateRightMutation`) over randomness you inject. See
[`problems/tsp`](../problems/tsp) for a complete, benchmarked use.

### Bounded caching — `knotkit/cache`

| Situation                                                                                  | Choose                   |
| ------------------------------------------------------------------------------------------ | ------------------------ |
| recently read keys are read next, and eviction must follow strict recency order            | `leastRecentlyUsedCache` |
| a minority of keys takes most reads, and a scan leaves more than one slot free of hot keys | `sieveCache`             |
| one-pass scans or keys requested once are common, and hot keys fit in 90% of capacity      | `s3FifoCache`            |
| eviction must follow a fact none of the three reads, such as recompute cost or a priority  | `customCache`            |

Every policy takes the same options: `capacity`, an optional `weigh` that makes capacity a total weight, and an optional
`timeToLive` with an injected `clock`. Switching policy changes the factory name and nothing else. When no built-in
policy provides the order you need, `customCache` takes the same options plus a `policy` you write; it runs slower than
the built-ins.

### Rate limits — `knotkit/rate-limit`

| Situation                                                                                                            | Choose                            |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| a trailing window may never admit more than the capacity, and `capacity` buffered instants per client fit the budget | `slidingWindowLogRateLimiter`     |
| two counters per client fit, and capacity plus the previous window's decayed remainder is acceptable                 | `slidingWindowCounterRateLimiter` |
| the contract is a sustained rate rather than a calendar window                                                       | `tokenBucketRateLimiter`          |
| the reset must land on a clock face every client can predict, and a boundary burst of twice the capacity is fine     | `fixedWindowRateLimiter`          |

Four algorithms share one `RateMeter` contract, and each states the most weight it admits in one trailing window: the
log exactly the capacity, the counter up to capacity plus the previous window's decayed remainder, the bucket the
capacity plus what refills during the window, and the fixed window twice the capacity across a boundary. A
`keyedRateLimitTable` holds one meter per client under a `maxKeyCount` bound and takes any object meeting the contract,
so two quotas per client are one meter you write.

### Queues and windows — `knotkit/deque`

| Situation                                                       | Choose                                |
| --------------------------------------------------------------- | ------------------------------------- |
| every element is a number                                       | `float64ArrayDeque`                   |
| any element is an object, a string, or null                     | `arrayDeque`                          |
| only the last N elements matter, and you need the one that left | either factory with `{ capacity: N }` |

Both ends use the queue verbs with the end named: `pushBack`/`popFront` for a first-in first-out queue,
`pushBack`/`popBack` for a stack. A push onto a full bounded deque returns the element it evicted.

## Choosing a persistence format

- If storage or transport accepts `Uint8Array` and compact canonical bytes matter, use the unsuffixed
  `serialize*`/`deserialize*` pair.
- `knotkit/snapshot-set` binary bytes are deterministic for the same history but are not canonical across equivalent
  current sets; do not use them for content addressing, deduplication, or equality.
- If a human, JSON-only system, or schema-free inspection step must read or edit the projection, use
  `serialize*Json`/`deserialize*Json`.
- If binary stores generic values, supply the same injective `ElementCodec<T>` on both sides. A non-injective codec
  voids the structure's round-trip contract.
- If a heap or priority queue is restored, re-supply the original semantic order and persist an application-level
  comparator identifier when more than one order can reach that restore site.

Treat bytes and projections as untrusted. Each owning package validates its format and throws a package-scoped
`ParseError`; passing one format to the other format's deserializer raises `WRONG_FORMAT`.

## Handling failures

Every Knotkit throw is a `KnotkitError` subclass with a stable `moduleName`, a `_tag` of `InvalidInputError` or
`ParseError`, and a `code` from that package's closed exported list. Branch through the structural guards
`isKnotkitError`, `isInvalidInputError`, and `isParseError` rather than on class identity, which does not survive
serialization, realms, or duplicate bundle copies:

```ts
import { isParseError } from 'knotkit/errors'

try {
  // …
} catch (error) {
  if (isParseError(error)) {
    // error.code is one of the owning package's *_PARSE_ERROR_CODES
  }
}
```

## Working reproducibly

1. Seed a generator from `knotkit/prng` and record the seed alongside any result you report.
2. Pass that generator into every sampling, evolution, or sketch call rather than letting a structure own it.
3. Serialize with the package's `serialize*` function when a result must outlive the process; restore with
   `deserialize*` and treat the payload as untrusted.

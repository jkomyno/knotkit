# Preinstall routing

Generated from the capability records for `knotkit@0.4.0`. Match the task to a module here. Use the installed capability
index for API details.

## `knotkit/bitset`

Provides exact membership, cardinality, set algebra, and order statistics over unsigned 32-bit ids, in one flat bitmap
or 65,536-id chunks

- filter membership over millions of non-negative integer ids without paying a byte per possible id
- combine two id sets by union, intersection, or difference without allocating a third set
- ask how many ids are at or below a value or inside a range, which id is the k-th smallest, or which id comes next or
  before
- walk a set of ids in ascending order without sorting them
- hold ids scattered across a wide range, such as row or document ids, without allocating the whole range

Use another option for these cases.

- a plain set over arbitrary keys, or over ids beyond 2^32 - 1 → Set or Map
- membership over unbounded values where a small false-positive rate is acceptable → knotkit/scalar-sketch
- read a set as it was at an earlier point while it keeps changing → knotkit/snapshot-set
- a boolean flag per vertex you already index by number, where membership is the only question → a pre-sized Uint8Array,
  as problems/mst and problems/tsp do
- track which elements are connected and merge groups → knotkit/disjoint-set
- persist the set in a format another implementation reads → your own encoder: the binary artifact is Knotkit's own and
  is not RoaringFormatSpec-compatible

## `knotkit/cache`

Bounds an in-memory key-value store by entry count or total weight, with least-recently-used, SIEVE, S3-FIFO, or
caller-supplied eviction and optional expiry

- keep repeated lookup results in memory under a fixed entry count, byte size, or other total cost
- share one asynchronous load across simultaneous requests for the same key and cache the result
- let stored results expire after a fixed time while the clock stays under test control
- find out which entries were pushed out to make room, so they can be flushed or logged
- switch the eviction policy for a given traffic shape without changing any call site
- evict in an order of my own, such as by recompute cost or an assigned priority, while the cache keeps handling
  weights, expiry, and iteration

Use another option for these cases.

- limit how many different keys can load at the same time → a concurrency limiter around the loader passed to asyncCache
- a map that must never drop an entry → Map
- store artifacts by the hash of their content and prove what a key returns → knotkit/cas
- give different entries different lifetimes inside one cache → one cache per lifetime, each built with its own
  timeToLive
- count how often keys occur in a stream without keeping the keys → knotkit/scalar-sketch

## `knotkit/cas`

Addresses wire-envelope artifacts by content hash and stores them through an injected backend

- store the same artifact once no matter how many callers write it
- prove that the bytes a store returned are the content a key names
- share artifacts between processes that do not share a filesystem
- keep serialized structures in an object store, a browser cache, or a Map behind one interface

Use another option for these cases.

- persist a structure to local disk in one process → the structure package's serialize function and the platform file
  API
- an artifact that must be readable without the hash that produced its key → a caller-chosen storage key and an envelope
  from knotkit/wire
- cryptographic collision resistance or signed artifacts → crypto.subtle with SHA-256, or signature verification over
  the envelope bytes
- a cache with eviction, expiry, or least-recently-used ordering → knotkit/cache
- mutable blobs whose key stays stable as content changes → a plain key-value backend; a content address changes with
  the content

## `knotkit/combinatorics`

Counts permutations, combinations, cycles, and set partitions exactly or in log space, and steps through combinations,
permutations, and Cartesian products in order

- count permutations or unordered combinations exactly
- visit every combination of k from n items in lexicographic order, as fresh arrays or in place without allocating
- visit every distinct ordering of a list, including one with repeated values, in lexicographic order
- visit every choice of one option per slot, the Cartesian product of option lists, without nested loops
- count permutations by cycle count, and set partitions by block count or in total, with Stirling and Bell numbers
- evaluate log-factorials and log binomial coefficients for large inputs

Use another option for these cases.

- simulate selecting items without replacement → knotkit/sampling
- visit combinations so each differs from the previous one by a single swapped item → a revolving-door Gray-code
  generator, such as the construction in cp-algorithms' Generating all K-combinations

## `knotkit/deque`

Queues elements at both ends in O(1) amortized time, over array and Float64Array ring buffers, with an optional fixed
capacity that turns the queue into a sliding window

- take items out in the order they arrived without Array.prototype.shift turning the loop quadratic
- add and remove items at both ends of a sequence, such as a breadth-first and depth-first hybrid
- keep only the last N values of a stream and learn which value just fell out, for a running sum or moving average
- hold a long numeric buffer in eight bytes per value with no per-element allocation
- read the k-th item from either end of a queue without removing anything

Use another option for these cases.

- always take the smallest or largest item rather than the oldest or newest → knotkit/heap
- evict entries by key, recency of use, or total weight → knotkit/cache
- insert or remove items in the middle, or overwrite an item by index → Array with splice, or a linked list
- a stack used at one end only → Array push and pop, which are already O(1)
- a bounded forward-only scan whose maximum size is known, such as a breadth-first walk over n vertices → a pre-sized
  Int32Array or Float64Array with head and tail cursors, indexed by two integers that only move forward; it never wraps
  or grows, so a deque only adds cost

## `knotkit/disjoint-set`

Tracks which elements belong to the same set, with dense-index, object, and struct-of-arrays layouts

- tell whether two items are already connected, while connections keep arriving one at a time
- merge two groups of items into one, pair by pair, and count how many groups remain
- run Kruskal's minimum spanning tree, or detect a cycle in an undirected graph
- group a large collection of items into its connected components
- drive percolation, image segmentation, or any equivalence relation that only ever grows by merging

Use another option for these cases.

- look up a value by key, or check whether a single value is present → Set, Map
- sort edges by weight before merging them one by one → Array.prototype.sort with a comparator
- read membership as it was at an earlier moment while the set keeps changing → knotkit/snapshot-set
- split a group apart, or undo a merge → rebuild the structure from the unions you kept, because a merge is never undone
- walk a graph's adjacency, or find the shortest path → knotkit/graph

## `knotkit/distance`

Compares vectors, probability distributions, sets, and strings and exposes each rule’s mathematical guarantees

- rank vector differences by coordinate magnitude or angle
- measure the extra information cost of approximating one probability distribution with another
- bound how much any event probability can change between two probability distributions
- compute exact set overlap or set distance
- count character edits, filter spelling candidates by a typo limit, or rank name matches and OCR corrections
- look up which direction to rank a comparison and whether it is symmetric or follows the triangle inequality

Use another option for these cases.

- estimate overlap when only set signatures fit in memory → knotkit/scalar-sketch
- find least-cost paths between graph vertices → knotkit/graph
- test whether samples plausibly came from a given distribution → knotkit/hypothesis-test
- search indexed documents with typo tolerance and relevance ranking → ZBSearch
  (https://www.zbsearch.dev/docs/zbsearch/search)

## `knotkit/distribution`

Computes probabilities, quantiles, moments, and seeded draws for named and caller-defined distributions

- compute probability below a threshold in a named distribution
- find a quantile for a distribution
- draw values from an injected source according to a distribution
- summarize observed numbers with a mean, variance, quantile, histogram, or correlation

Use another option for these cases.

- shuffle or sample from an array → knotkit/sampling
- fit a distribution's parameters to data → SciPy or R
- test whether draws fit a distribution → knotkit/hypothesis-test
- evaluate a multivariate distribution → SciPy or R

## `knotkit/e-graph`

Propagates equalities through expressions and extracts a minimum-cost equivalent expression

- share repeated subexpressions even when their operands were built from different equivalent terms
- recognize that replacing an operand with an equal operand preserves an expression
- select the cheapest equivalent expression under a caller's operator prices

Use another option for these cases.

- merge groups of opaque values → knotkit/disjoint-set
- discover substitutions by pattern matching and repeatedly applying rewrite rules → egglog

## `knotkit/errors`

Provides the base error classes every Knotkit package throws from, discriminated by package, category, and cause

- catch a failure from any Knotkit package without importing each package's own error classes
- read which package failed, which category, and the exact code from a caught error
- recognize a Knotkit error that crossed a realm or came from a duplicate copy of a package, where instanceof reports a
  false negative
- format an unknown thrown value into a message without a hostile toString replacing the caller's error
- fail a decode on the first invalid element using the throwing package's own error class and code

Use another option for these cases.

- throw or catch errors in an application that depends on no Knotkit package → the platform Error class or a
  project-local subclass with its own codes
- throw a concrete error from your own Knotkit package → extend InvalidInputError or ParseError with a package-scoped
  subclass and a closed code list
- carry an error's package name, category, and code across a process or JSON boundary → an explicit error envelope
  marshalled by the caller, because no class here serializes
- validate caller input or decode a payload for a structure that is not a Knotkit package → a schema validator such as
  Zod, or a project-local error class

## `knotkit/evolution`

Runs deterministic population evolution with index-based parent selection and immutable permutation operators

- find a good route or schedule where improving one position at a time gets stuck
- keep the best candidate seen across generations while a whole population changes
- select parents in proportion to rank, then recombine two orderings into one child ordering
- run an optimizer deterministically from a seed so a recorded run replays exactly
- decide when to stop from a stagnation count instead of a fixed generation budget
- mutate or cross a permutation without touching the array the caller handed in

Use another option for these cases.

- a seeded random source, or control over the draw sequence → knotkit/prng
- draw a sample, a pair, or a weighted selection outside a population → knotkit/sampling
- a stopping rule, a checkpoint schedule, or a per-generation trace → caller code around bounded `run` calls; the engine
  retains only the current generation
- optimize real-valued parameters where a gradient exists → a derivative-based optimizer, since the shipped operators
  act on permutations
- order the population by score → Array.prototype.sort over `snapshot().population`

## `knotkit/fixpoint`

Solves the least fixed point of monotone equations with declared dependencies, including cycles, within an evaluation
budget

- find which recursive schema definitions accept null through positive reference, union, and intersection rules
- propagate dataflow facts through a control-flow graph until every reachable equation stabilizes
- compute liveness or reachability across mutually dependent facts with a deterministic worklist
- bound equation evaluation and distinguish budget exhaustion from convergence

Use another option for these cases.

- find an execution order for an acyclic dependency graph → knotkit/graph
- represent term equalities and extract an equivalent expression → knotkit/e-graph
- run effectful batch or streaming pipelines → a pipeline runner such as Apache Beam

## `knotkit/frequency-table`

Maintains exact counts, prefix sums, range sums, and rank selection over a fixed integer domain

- read the exact number of occurrences of a key
- track repeated integer observations as items enter and leave
- sum frequencies between two bounds after updates
- read a median or quantile by its position among all observations

Use another option for these cases.

- rank keys under a custom comparator or store payloads → knotkit/ordered-map
- membership and set algebra on unique unsigned IDs → knotkit/bitset
- prefix sums over immutable signed values → a prefix-sum array
- estimate per-key frequencies in a stream with bounded memory → knotkit/scalar-sketch

## `knotkit/graph`

Provides breadth-first search, Dijkstra, topological order, and connected components over integer-vertex graphs, stored
as adjacency lists, compressed sparse rows, or an adjacency matrix

- find the fewest-hops route between two points or the cheapest routes to selected destinations, all reachable points,
  or between every pair on a small graph
- order tasks, builds, or courses so every dependency comes first, or find the cycle that makes that impossible
- count the islands or connected pieces of a map, a grid, or a network, and say which piece each item is in
- decide whether one item can reach another, list the steps of the path between them, or answer it for every pair at
  once, such as every task's transitive dependencies
- ask who depends on an item and what it depends on, with in-degree and out-degree
- store a graph from an edge list as compact typed arrays, and persist it as bytes

Use another option for these cases.

- merge groups and ask whether two items are connected, without keeping the edges → knotkit/disjoint-set
- a visited flag per vertex you already index by number → a pre-sized Uint8Array
- a graph keyed by strings with attributes on every node and edge, or a format such as GraphML → graphology
- maximum flow, matching, minimum spanning trees, or strongly connected components → Effect's Graph module, until a
  caller moves one of them here
- an ordered frontier of your own, such as A* with a heuristic → knotkit/heap

## `knotkit/hash`

Computes deterministic non-cryptographic XXH64 hashes, identical across browsers, Node.js, and Bun

- fingerprint bytes, text, or an unsigned integer the same way in every browser, Node.js, and Bun runtime
- shard keys across buckets or deduplicate records by a cheap fingerprint
- hash table keys without allocating or retaining a copy of the input
- reproduce earlier digests in a later process from a persisted algorithm version and seed
- hash a large payload chunk by chunk without holding it all in memory

Use another option for these cases.

- hash a password, sign a message, or authenticate data with a secret → crypto.subtle from Web Crypto
- resist collisions from an adversary who chooses the input → SHA-256 through crypto.subtle in Web Crypto
- count distinct values, or estimate their frequencies, in bounded memory → knotkit/scalar-sketch
- checksum a large artifact at maximum throughput → the xxhash-wasm package, which runs the same algorithm in
  WebAssembly
- persist a whole data structure and re-read it later → the structure package's serialize function

## `knotkit/heap`

Provides binary and k-ary min/max heaps plus indexed priority queues, ordered by caller-supplied comparators

- repeatedly take the smallest or largest item from a changing collection
- run Dijkstra, Prim, or A* with decrease-key on a keyed queue
- keep a running top-k over a stream, evicting the worst entry as it arrives
- schedule tasks by priority, change their priority, or cancel queued work
- drain a set in sorted order without sorting all of it first

Use another option for these cases.

- sort a fixed array once → Array.prototype.sort with a comparator
- an exact set or map, with no ordering → Set, Map
- track which elements are connected, and merge groups → knotkit/disjoint-set
- count distinct values or estimate frequencies in bounded memory → knotkit/scalar-sketch
- decrease-key when values are sparse or arbitrary, or the dense integer domain capacity is unknown → minPriorityQueue
  (binary-priority-queue-min) from knotkit/heap

## `knotkit/hypothesis-test`

Computes t-test, ANOVA, rank-test, goodness-of-fit, and exact-test p-values for counts, samples, and contingency tables

- compute a chi-square p-value for observed counts against category probabilities
- test whether draws fit a continuous distribution with Kolmogorov-Smirnov
- compare the distributions of two samples
- test one sample mean, two sample means, or paired measurements with a t-test, or three or more group means with a
  one-way ANOVA, or compare samples by rank with Mann-Whitney U, Wilcoxon signed-rank, or Kruskal-Wallis
- test an observed success count using an exact binomial p-value
- calculate a two-sided or directional Fisher exact p-value for a 2-by-2 table

Use another option for these cases.

- evaluate a probability or draw from a named distribution → knotkit/distribution
- analyze regression, multi-factor or repeated-measures ANOVA, or paired-group rank tests such as Friedman → SciPy or R
- test chi-squared independence or Fisher exact on a larger contingency table → SciPy or R

## `knotkit/interval-index`

Indexes closed intervals over a caller-supplied order and finds every interval that holds a point or overlaps a range

- find which SSTables' [minKey, maxKey] fence pointers can hold a key on a level-0 read
- select every table in the next level whose key range overlaps a compaction input
- find every booking, lease, or time window that covers a moment or overlaps a span
- keep a set of ranges that are added and removed by id while answering overlap queries
- match ranges whose endpoints are byte strings, numbers, or any keys with a total order

Use another option for these cases.

- look up, rank, or scan single keys rather than ranges → knotkit/ordered-map
- membership or range counts over unsigned 32-bit integer ids → knotkit/bitset
- a compact immutable block of sorted byte-keyed entries with seeks → knotkit/sorted-block
- the longest stored prefix of a delimiter-separated key → knotkit/trie
- overlap queries over rectangles or boxes in two or more dimensions → an R-tree library such as rbush

## `knotkit/inverted-index`

Indexes records by exact keys and scans sorted record IDs for one key or the union of several, using packed posting
lists

- look up all records tagged with an exact key after reading the input once
- visit records carrying any requested tag once, in their original order
- group record positions by feature when a record can supply several features or repeat one

Use another option for these cases.

- add or remove associations between queries → Map<K, Set<number>>
- match a delimiter-separated key by longest prefix → knotkit/trie
- combine mutable sets of integer IDs → knotkit/bitset

## `knotkit/key-encoding`

Encodes integers, doubles, byte strings, strings, and tuples of them as byte keys whose unsigned byte order matches the
values' order

- build a composite key such as (user id, timestamp) that a byte-ordered store sorts field by field
- sort one field of a composite key descending, such as newest version first, without a custom comparator
- store signed integers or doubles as keys that sort numerically rather than by their raw bytes
- scan every key that starts with a prefix by computing the range's exclusive upper bound
- compare or sort Uint8Array keys in the order memcmp, LevelDB, or IndexedDB uses

Use another option for these cases.

- persist a whole data structure and read it back later → the structure package's serialize function, over knotkit/wire
- fingerprint or shard keys where only equality matters, not order → knotkit/hash
- sort strings by human language rules, case-insensitively, or with accents folded → Intl.Collator
- keep keys in comparator order in memory and query rank or ranges → knotkit/ordered-map
- encode arbitrary nested JSON values or schema-evolving records → a general serializer such as JSON, CBOR, or
  MessagePack, which does not preserve order

## `knotkit/ordered-map`

Stores keys in comparator order with insertion, deletion, rank, selection, ceiling, floor, and range scans in either
direction, as a B-tree or an indexed skip list

- read the k-th smallest key while keys enter and leave
- count keys at or below a bound
- find the nearest stored key at or above, or at or below, a probe
- iterate key-value entries in a sorted range, from a start key onward, or in descending order
- buffer sorted writes in memory before flushing them in key order, as an LSM MemTable does

Use another option for these cases.

- only keyed lookup with identity equality → Map
- rank and selection over bounded unsigned integer IDs without payloads → knotkit/bitset
- only the smallest or largest element of a changing queue → knotkit/heap
- an immutable sorted block of byte-keyed entries with seeks → knotkit/sorted-block

## `knotkit/prefix-index`

Enumerates a bounded number of distinct strings that start with a prefix in UTF-16 order

- fetch up to a fixed number of autocomplete candidates from a static vocabulary
- expand the last query token into matching terms before an exact posting query
- list identifiers or paths starting with a string without scanning all keys

Use another option for these cases.

- find a stored delimiter-separated key that prefixes the query → knotkit/trie
- update keys between ordered range queries → knotkit/ordered-map
- rank documents after expanding the query → knotkit/term-index

## `knotkit/prng`

Generates seeded pseudorandom numbers and unbiased integers for reproducible simulations and tests

- replay the same random sequence from a seed in tests, simulations, or procedural generation
- roll an unbiased integer in 1..n without modulo bias
- draw unsigned 64-bit values larger than 2^53 without losing precision or capping the bound
- give parallel workers non-overlapping subsequences of one sequence
- produce the same random values in a browser, in Node.js, and in Bun

Use another option for these cases.

- generate tokens, passwords, keys, or nonces an attacker cannot predict → uniku (https://www.npmjs.com/package/uniku)
- one throwaway random number with no reproducibility requirement → the platform Math.random function
- shuffle an array or pick a weighted choice → knotkit/sampling
- derive a fingerprint or a shard key from bytes or text → knotkit/hash
- draw from a named distribution → knotkit/distribution
- test whether draws fit a distribution → knotkit/hypothesis-test

## `knotkit/rate-limit`

Limits each client's request weight by a fixed window, a sliding window, or a token bucket, returning the least whole
millisecond a denial must wait

- limit one client's request weight and tell it the least whole millisecond to wait before retrying
- limit many clients without letting the per-client table grow with every client ever seen
- choose a rate-limit algorithm by the most weight it admits in a trailing window rather than by its name
- combine two limits for one client into one meter a keyed table accepts like a built-in kind
- prove a limiter's worst case and its retry boundary by replaying the same arrival schedules

Use another option for these cases.

- RateLimit or Retry-After response headers, or middleware for one server framework → the server's own response layer,
  fed by the decision's retryAfter
- a limit shared across processes or kept outside memory → a store with its own atomic increment and expiry, such as
  Redis, behind a caller-supplied meter
- delaying a request until it fits → a queue or a scheduler in front of the request handler
- bounding how many requests are in flight at once → a concurrency semaphore in the server
- a decision that survives the process, as meter state on disk → a caller-supplied meter over a durable store, which the
  keyed table accepts

## `knotkit/sampling`

Draws unbiased subsets, pairs, shuffles, and weighted samples over injected randomness

- pick k distinct items from a population or an index range without shuffling the whole population
- shuffle a copy of a list reproducibly, so a rerun from the same seed yields the same order
- pick one item in proportion to its weight, or k items in proportion to their weights without replacement
- keep a bounded uniform sample of a stream whose length is not known in advance
- pick two distinct items, optionally at least a minimum number of positions apart
- replay a simulation or a generated test fixture exactly from a recorded seed

Use another option for these cases.

- a seeded random source of your own, or the sequence the draws come from → knotkit/prng
- randomness an attacker must not be able to predict → crypto.getRandomValues
- sample with replacement → one weighted draw per item over a shared random source
- keep the drawn items ordered, or evict the weakest of them as more arrive → knotkit/heap
- estimate how many distinct values a stream held, or how often one occurred → knotkit/scalar-sketch
- draw from a named distribution → knotkit/distribution
- test whether draws fit a distribution → knotkit/hypothesis-test

## `knotkit/scalar-sketch`

Provides reducible Bloom filter, HyperLogLog, Count-Min Sketch, and MinHash sketches over four scalar domains

- count distinct visitors without storing every visitor
- check whether an id or URL was already processed, with a small false-positive rate and no false negatives
- find the heavy hitters of a stream without keeping a counter per key
- estimate how much two large sets overlap without holding both of them
- answer those questions per partition and merge the answers afterwards
- keep the answer in a fixed-size summary that is serialized now and queried later

Use another option for these cases.

- an exact set, where a false positive is unacceptable → Set, Map
- the exact count of a value, or a count that never exaggerates → Map<K, number>
- read back the values that were observed → knotkit/snapshot-set
- keep a bounded random sample of the stream instead of a summary of it → knotkit/sampling
- test membership in a key set that is complete before the first query and never changes, in fewer bytes →
  knotkit/static-filter

## `knotkit/snapshot-set`

Keeps every snapshot readable for the lifetime of the set, at O(1) mutation and snapshot cost

- read a set as it was at an earlier point, while it keeps changing
- answer whether a value was present at a given moment, for an audit trail or a change log
- serve MVCC reads: older readers keep their view while a writer mutates
- keep an undo stack over membership, or time-travel debug a collection, without cloning it per step
- report when each value joined and left a live set, as of any snapshot taken earlier

Use another option for these cases.

- a plain set with no history → Set
- keep every version of a keyed value, not just membership → a persistent data-structure library such as immutable.js,
  or structuredClone per version
- record which elements belong to the same group, and merge groups → knotkit/disjoint-set
- reclaim the memory a snapshot holds once nobody reads it → drop the id and rebuild the set from your own change log,
  because a snapshot lives for the set's lifetime
- serialize identically-behaving sets to identical bytes → your own canonical projection, because a snapshot-set
  artifact records the mutation path it took

## `knotkit/sorted-block`

Packs byte-keyed entries, given in ascending key order, into one immutable prefix-compressed block with point reads,
seeks, and range scans

- build the data or index block of a sorted string table from key-value pairs already in key order
- store many sorted Uint8Array keys that share long prefixes in fewer bytes than an array of pairs
- look up, seek to the first key at or above a bound, or scan a key range in a block built once
- persist a sorted run as bytes and reload it with every offset, varint, and key order validated
- trade block size against lookup cost by choosing how often a key is stored whole

Use another option for these cases.

- insert, update, or delete keys after the structure is built → knotkit/ordered-map
- turn integers, strings, or tuples into byte keys whose order matches the values → knotkit/key-encoding
- merge several sorted runs before building a block (resolve equal keys in the merged stream) → knotkit/sorted-merge
- look up keys by exact match only, with no order, seek, or range scan → Map
- a whole persistent store with writes, compaction, and crash recovery → an embedded key-value store such as SQLite,
  LevelDB, or RocksDB

## `knotkit/sorted-merge`

Lazily merges sorted iterables in comparator order, preserving duplicates and source order on ties

- read only the first few items across several already-sorted inputs
- merge sorted runs or posting lists with one buffered item per input
- combine sorted streams with deterministic ordering for equal items
- merge sorted async streams, such as remote SSTable block reads, without buffering whole inputs

Use another option for these cases.

- order an input whose items arrive unsorted → Array.from(input).toSorted(order)
- keep one item per key from a stream of unsorted arrivals → Map
- insert and remove independent items from an ordered queue → knotkit/heap

## `knotkit/static-filter`

Builds immutable Binary Fuse membership filters over a known set of byte keys, with no false negatives and fewer bytes
than a Bloom filter at the same false-positive rate

- skip a disk or network read for a key that an immutable table or file certainly does not hold
- check membership in a set of byte keys that is known in full before the first query and never changes
- keep a membership test for millions of keys in the smallest memory a Worker or browser tab can spare
- ship a compact membership summary beside an SSTable, a static index, or a release artifact and reload it later
- pick between a 0.39% and a 0.0015% false-positive rate at 9 to 10 or 18 to 20 bits per key

Use another option for these cases.

- add keys one at a time after the filter is built, or merge filters from several partitions → knotkit/scalar-sketch
- an exact set, where a false positive is unacceptable → Set
- read back, list, or count the keys that were stored → knotkit/sorted-block
- count distinct keys or estimate how often a key occurs → knotkit/scalar-sketch
- membership against an adversary who can choose keys to collide, or a signed proof of membership → a cryptographic
  accumulator or a Merkle tree

## `knotkit/term-index`

Indexes tokenized documents with exact term counts and ranks matching document IDs by BM25

- rank documents matching any of a set of exact tokens
- restrict ranked search to eligible document IDs without changing corpus statistics
- read term counts per document and document frequencies without scanning the corpus

Use another option for these cases.

- find records by exact tags without storing occurrence counts → knotkit/inverted-index
- add or remove postings between searches → Map<string, Map<number, number>>
- index raw text with stemming, typo tolerance, or automatic prefix expansion → zbsearch

## `knotkit/trie`

Resolves delimiter-separated token keys by longest prefix in a single walk

- find the longest known key that prefixes a query, such as a tool slug or a route segment
- resolve a dotted path, package name, or header name against a catalog built once
- fall back from a specific entry to a broader one, including an empty default key
- look up a known set of token sequences by prefix without slicing and re-joining candidates

Use another option for these cases.

- look up a value by an exact key only, never by a prefix → Map
- decide the delimiter, or normalize case and Unicode before matching → String.prototype.split and
  String.prototype.toLowerCase before building or querying keys
- match a string against wildcards, character classes, or a range → RegExp
- iterate stored keys in sorted order → Array.prototype.sort over Map.keys()
- enumerate stored string keys that begin with a query prefix → knotkit/prefix-index
- find keys sharing a suffix, or containing a substring → a scan over Map.keys() with String.prototype.includes, or a
  suffix automaton

## `knotkit/wire`

Encodes bounded binary envelopes and element codecs for Knotkit structures

- encode a package-identified binary artifact with validated section geometry
- declare a module's binary artifact once so every decoder runs the same prelude and raises the same codes
- encode generic values with an injected byte codec
- prove an element codec injective over a run before emitting an artifact
- share bounded little-endian wire primitives across data-structure packages
- hand closure state to a package serializer without widening its public interface

Use another option for these cases.

- persist a Knotkit data structure directly → the structure package's serialize function
- produce a human-readable persistence artifact → the structure package's Json serializer
- compress a binary artifact → CompressionStream

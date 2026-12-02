# knotkit

## 0.4.0

### Minor Changes

- 8171ace: `knotkit/graph` adds `transitiveClosure`, which answers reachability between every pair of vertices as a bit
  matrix, and `reaches` to read one pair from it. Use it to list what every task depends on, directly or through other
  tasks.
- 42f5840: `knotkit/fixpoint` adds a bounded solver for the least fixed point of monotone equations. Use it to propagate
  facts through dependencies, including cycles in control flow or recursive schemas.
- 595f1e5: `knotkit/cache` adds `asyncCache`. Concurrent `getOrCompute` calls for the same key share one load, and the
  loader starts on a miss before the call returns. Successful results use the backing cache's eviction and expiry
  policies. Oversized results are returned uncached. Deleting a key or clearing the cache prevents pending results from
  repopulating it.
- 81e1446: `knotkit/distance` adds exact and bounded Levenshtein and Damerau–Levenshtein, Hamming and Indel distances,
  Jaro–Winkler similarity, and weighted Levenshtein over Unicode code points. Use the bounded comparisons to score
  candidates within an inclusive typo tolerance.

## 0.3.0

### Minor Changes

- 5696312: `knotkit/heap` adds `delete(value)` to all indexed priority queues. Cancel a queued value by identity and
  receive `true` if it was removed or `false` if it was absent. The value can be queued again after deletion.

## 0.2.0

### Minor Changes

- ad5afe8: combinatorics: add `combinations`, which lazily yields every combination of k from n item indices in
  lexicographic order
- 0fee749: combinatorics: add `combinationCursor`, `permutationCursor`, and `tupleCursor`, which check their arguments
  once and then step through an enumeration in lexicographic order without a per-step check or allocation
- 3a0246a: combinatorics: add `nextCombination`, which steps a combination of k from n item indices to its lexicographic
  successor in place
- 55e3421: combinatorics: add `nextPermutation`, which rearranges numbers into their next lexicographic permutation in
  place and visits each distinct arrangement of repeated values once
- e86054e: combinatorics: add `nextTuple`, which advances a mixed-radix tuple to its lexicographic successor in place,
  enumerating the Cartesian product of option lists

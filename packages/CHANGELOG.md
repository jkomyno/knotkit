# knotkit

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

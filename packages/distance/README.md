# `knotkit/distance`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/distance/)

Compare vectors by coordinate difference or direction, probability distributions by information loss or event
probability gaps, sets by exact overlap, and strings by the edits that turn one into the other. The catalog exposes each
comparison's input domain, score direction, symmetry, and triangle-inequality guarantee.

## Install

```sh
npm install knotkit
```

Knotkit is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

### Filter spelling candidates

When a search box allows one typo, pass that budget to `boundedLevenshtein`. The result is the exact edit count within
the budget and `undefined` above it. Keep zero to include exact matches.

```ts
import { boundedLevenshtein } from 'knotkit/distance'

const query = 'headphones'
const candidates = ['headphnes', 'headset', 'headphones']
const matches = candidates
  .flatMap((candidate) => {
    const edits = boundedLevenshtein(query, candidate, 1)
    return edits === undefined ? [] : [{ candidate, edits }]
  })
  .sort((first, second) => first.edits - second.edits)

console.log(matches)
// [{ candidate: 'headphones', edits: 0 }, { candidate: 'headphnes', edits: 1 }]
```

### Count swaps or positional mismatches

The middle letters of `form` and `from` swap places. Damerau–Levenshtein counts that as one edit. Levenshtein can change
the same two letters with two substitutions. For inventory codes with fixed positions, Hamming counts how many positions
disagree.

```ts
import { damerauLevenshtein, hamming, levenshtein } from 'knotkit/distance'

console.log(levenshtein('form', 'from')) // 2
console.log(damerauLevenshtein('form', 'from')) // 1
console.log(hamming('AB17', 'AB71')) // 2 positional mismatches
```

### Compare sets, vectors, and distributions

```ts
import { DISTANCE_RULES, jaccardDistance, totalVariationDistance } from 'knotkit/distance'

const distance = jaccardDistance(new Set(['a', 'b']), new Set(['b', 'c']))
// 2 / 3

const rule = DISTANCE_RULES['kullback-leibler-divergence']
const nats = rule.compare([1, 0], [0.5, 0.5])
// Math.log(2)

const eventGap = totalVariationDistance([0.75, 0.25], [0.5, 0.5])
// 0.25, or 25 percentage points
```

For runtime selection, look up each rule and narrow its `inputDomain` before calling `compare`.

```ts
import { DISTANCE_KINDS, DISTANCE_RULES } from 'knotkit/distance'

const scores = DISTANCE_KINDS.flatMap((kind) => {
  const rule = DISTANCE_RULES[kind]
  if (rule.inputDomain === 'numeric-vector' && rule.triangleInequality === true) {
    return [{ kind, score: rule.compare([0, 0], [3, 4]) }]
  }
  return []
})
// [{ kind: 'manhattan', score: 7 }, { kind: 'euclidean', score: 5 }]
```

### Score names, OCR corrections, and diffs

```ts
import { boundedDamerauLevenshtein, indel, jaroWinklerSimilarity, weightedLevenshtein } from 'knotkit/distance'

console.log(boundedDamerauLevenshtein('form', 'from', 1)) // 1
console.log(jaroWinklerSimilarity('MARTHA', 'MARHTA').toFixed(3)) // '0.961'
console.log(indel('cat', 'cut')) // 2
console.log(
  weightedLevenshtein('C0DE', 'CODE', {
    insertion: 1,
    deletion: 1,
    substitution: (from, to) => (from === '0' && to === 'O' ? 0.25 : 1),
  }),
) // 0.25
```

## Choose a string comparison

| Use                         | When                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `levenshtein`               | You need an exact score for every pair, using insertions, deletions, and substitutions. |
| `boundedLevenshtein`        | You have a fixed typo budget and only need scores for candidates within it.             |
| `damerauLevenshtein`        | You want a swapped pair of adjacent letters to cost one edit, as in `form` and `from`.  |
| `hamming`                   | You compare fixed-width values and each position has an independent meaning.            |
| `boundedDamerauLevenshtein` | You have a typo budget and want adjacent swaps to count as one edit.                    |
| `jaroWinklerSimilarity`     | You rank names or labels and want a shared beginning to raise their similarity.         |
| `indel`                     | Your diff counts only insertions and deletions. A substitution costs two operations.    |
| `weightedLevenshtein`       | You can price different edits, such as an OCR engine confusing `0` with `O`.            |

Each call scores two whole strings. You can loop over any iterable of candidate strings and score them one at a time.
For a search box backed by indexed documents, use a search engine that handles tokenization, candidate lookup, and
ranking. [ZBSearch typo tolerance](https://www.zbsearch.dev/docs/zbsearch/search)

Strings are compared as supplied, one Unicode code point at a time, with case preserved. Normalize both strings with
`normalize('NFC')` if composed `é` and `e\u0301` should count as equal. A visible character made of several code points
can take several edits.

## API

| Kind                          | Named function              | Result                                           | Symmetric | Triangle inequality   |
| ----------------------------- | --------------------------- | ------------------------------------------------ | --------- | --------------------- |
| `manhattan`                   | `manhattanDistance`         | Sum of absolute coordinate differences (L₁)      | Yes       | Holds                 |
| `euclidean`                   | `euclideanDistance`         | Straight-line distance (L₂)                      | Yes       | Holds                 |
| `squared-euclidean`           | `squaredEuclideanDistance`  | Sum of squared coordinate differences            | Yes       | Fails                 |
| `mean-squared-error`          | `meanSquaredError`          | Average of squared coordinate differences        | Yes       | Fails                 |
| `cosine-similarity`           | `cosineSimilarity`          | Directional similarity from −1 through 1         | Yes       | Inapplicable          |
| `cosine-distance`             | `cosineDistance`            | One minus cosine similarity                      | Yes       | Fails                 |
| `kullback-leibler-divergence` | `kullbackLeiblerDivergence` | Directional relative entropy in nats             | No        | Fails                 |
| `total-variation-distance`    | `totalVariationDistance`    | Largest absolute gap in event probability        | Yes       | Holds                 |
| `jaccard-similarity`          | `jaccardSimilarity`         | Fraction of the union present in both sets       | Yes       | Inapplicable          |
| `jaccard-distance`            | `jaccardDistance`           | Fraction of the union present in only one set    | Yes       | Holds                 |
| `levenshtein`                 | `levenshtein`               | Minimum insertions, deletions, and substitutions | Yes       | Holds                 |
| `damerau-levenshtein`         | `damerauLevenshtein`        | Minimum edits including adjacent swaps           | Yes       | Holds                 |
| `hamming`                     | `hamming`                   | Positional mismatches at equal lengths           | Yes       | Holds at fixed length |
| `indel`                       | `indel`                     | Minimum insertions and deletions                 | Yes       | Holds                 |
| `jaro-winkler-similarity`     | `jaroWinklerSimilarity`     | Prefix-adjusted similarity from 0 through 1      | Yes       | Inapplicable          |

`DISTANCE_KINDS` is the frozen list of rule names. `DISTANCE_RULES[kind]` is a frozen entry with a callable `compare`
and the fields `inputDomain`, `better`, `symmetric`, and `triangleInequality`. When ranking scores, `better` is
`'lower'` for distances, errors, and divergences and `'higher'` for similarities. `triangleInequality` is `true` when
the inequality holds for the mathematical function on its input domain, `false` when there are counterexamples, or
`null` for a similarity score. Floating-point rounding and overflow still apply.

- **Numeric vectors** are nonempty, dense arrays or typed arrays of finite coordinates. The two dimensions must agree.
  Cosine also requires both vectors to be nonzero.
- **Probability vectors** list masses for the same outcomes in the same order. Each entry must be in [0, 1] and each
  vector must sum to one within `PROBABILITY_TABLE_SUM_TOLERANCE` from `knotkit/distribution`. Accepted masses are
  divided by their vector totals. For `kullbackLeiblerDivergence(p, q)`, positive `p[i]` with zero `q[i]` gives
  `Infinity`. An outcome with zero mass under both contributes zero. One nat is `1 / Math.log(2)` bits.
- **Sets** are `ReadonlySet` values using ordinary JavaScript set equality. Two empty sets have Jaccard similarity one
  and distance zero.
- **Strings** are compared as Unicode code-point sequences. Hamming distance requires equal code-point counts.

`boundedLevenshtein` and `boundedDamerauLevenshtein` return the exact distance within their inclusive limit and
`undefined` above it. Both take a nonnegative safe integer as their third argument.

`jaroWinklerSimilarity` gives higher scores to closer strings. Above a Jaro score of 0.7, up to four matching leading
code points earn a boost of 0.1 times the remaining gap to 1 per point.

`weightedLevenshtein(first, second, costs)` accepts finite nonnegative insertion, deletion, and substitution costs. The
substitution cost may be a function of the two differing code points, in source-to-target order. Use a deterministic
function without side effects. The score is the cheapest alignment. Equal positions cost zero and each paired mismatch
incurs one substitution, which can cost more than deletion plus insertion. Reversing the arguments can change the
result. Very large costs can yield `Infinity`.

`totalVariationDistance(p, q)` sums the absolute differences between normalized masses and halves the sum. The result is
in [0, 1]. A distance of 0.05 bounds the gap in probability of any event to five percentage points. An event can contain
several outcomes. Use the same outcome order for both vectors and supply zero for a missing outcome.

`jaccardOverlap(first, second)` returns `intersection`, `union`, and `similarity` in one pass. It lets callers return
exact counts alongside a Jaccard threshold result.

`uncheckedSquaredEuclideanDistance(first, second, secondOffset = 0)` scores an already validated window in a packed
vector. The caller supplies finite coordinates and ensures the window covers `first.length` entries. It sums in
coordinate order with ordinary binary64 arithmetic. The checked `squaredEuclideanDistance` scales its sum for inputs
near the floating-point limits.

For two points with already validated finite coordinates,
`uncheckedEuclideanDistance2D(firstX, firstY, secondX, secondY)` calls `Math.hypot` on the two differences.
`uncheckedSquaredEuclideanDistance2D` takes the same arguments and sums the two squared differences with ordinary
binary64 arithmetic. Both take constant time and allocate no arrays.

| Function                                                   | Result                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| `jaccardOverlap(first, second)`                            | `intersection`, `union`, and `similarity` in one pass          |
| `uncheckedSquaredEuclideanDistance(first, second, offset)` | Squared distance over a validated window, no checks            |
| `uncheckedEuclideanDistance2D(x1, y1, x2, y2)`             | Distance between two validated points via `Math.hypot`         |
| `uncheckedSquaredEuclideanDistance2D(x1, y1, x2, y2)`      | Squared distance between two validated points, no `Math.hypot` |

All comparisons leave the inputs unchanged.

## Errors

`DistanceInvalidInputError` carries one of these codes.

| Code                     | Condition                                                                |
| ------------------------ | ------------------------------------------------------------------------ |
| `INVALID_DIMENSION`      | Vector dimensions are unequal or empty                                   |
| `NON_FINITE_COORDINATE`  | A numeric coordinate is missing, infinite, or NaN                        |
| `ZERO_VECTOR`            | A cosine comparison receives a zero vector                               |
| `INVALID_PROBABILITIES`  | A mass is outside [0, 1] or the total is outside the allowed tolerance   |
| `INVALID_MAX_DISTANCE`   | An edit limit is negative, fractional, or outside the safe integer range |
| `UNEQUAL_STRING_LENGTHS` | A Hamming comparison receives strings with different code-point counts   |
| `INVALID_EDIT_COST`      | A supplied or evaluated edit cost is negative, infinite, or NaN          |

## Performance

Vector and probability comparisons take O(n) time and O(1) additional space. Jaccard visits the smaller set and takes
O(min(a.size, b.size)) membership checks and O(1) additional space. The benchmarks use seeded 768-coordinate vectors,
768-outcome distributions, and two 768-element sets with half their members in common. They also measure `Math.hypot`
with an explicit difference array and Jaccard with materialized set operations.
[Benchmark cases](./__tests__/bench/distance.bench.ts)

For string lengths `m` and `n` in code points, exact Levenshtein takes O((m + 1)(n + 1)) time and O(m + n) extra space.
With an edit limit `k`, bounded Levenshtein visits at most `2k + 1` cells per row and can reject a candidate before
visiting every row. The benchmarks compare that path with exact distance plus a cutoff on nearby and unrelated text.
Damerau–Levenshtein retains a prefix matrix. The bounded variant stores only the diagonals that fit the budget when that
uses fewer cells. Indel compares many prefix positions at once with 32-bit words for shorter inputs and uses one
dynamic-programming row on longer inputs. Jaro–Winkler uses occurrence lists to match longer strings in expected linear
time. Weighted Levenshtein removes shared ends and runs in quadratic time and linear space in the worst case. Hamming
scans equal-length strings once with constant extra space.

Run it from `packages/distance`:

```sh
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts
```

## How it works

Euclidean and squared-error rules scale the sum of squares so that an intermediate square can exceed the floating-point
range while the final distance or mean remains finite. Cosine scales each vector before computing its norm. Cosine
distance uses half the squared difference of the two unit vectors to preserve small distances between nearly parallel
inputs.

KL sums `p log(p/q) - p + q` over the aligned, normalized masses. The linear terms cancel when summed. For nearby
positive masses, a series expansion preserves values that subtraction of nearly equal terms can erase. Jaccard counts
the intersection by testing membership in the larger set and computes the union size from the two input sizes.

Levenshtein finds the cheapest sequence of edits by comparing string prefixes. The bounded comparison only visits prefix
pairs whose lengths differ by at most the limit. Damerau–Levenshtein tracks the previous occurrence of each code point
so a transposition can account for insertions and deletions between its endpoints.

## Formal verification

`bun run check:structures distance` compares the four additional string comparisons against bounded reference models.
The models use an edit-graph search for bounded Damerau–Levenshtein, a longest common subsequence for Indel, exact
ratios for Jaro–Winkler, and a recursive alignment for weighted Levenshtein. The
[Dafny proof record](../../verification/proofs/README.md#string-distances) describes the symbolic lemmas and their
connection to the implementation.

## References

- [Kullback and Leibler, On Information and Sufficiency](https://doi.org/10.1214/aoms/1177729694).
- [Kosub, A note on the triangle inequality for the Jaccard distance](https://arxiv.org/abs/1612.02696).
- [Lowrance and Wagner, An Extension of the String-to-String Correction Problem](https://doi.org/10.1145/321879.321880).
- [Wagner and Fischer, The String-to-String Correction Problem](https://doi.org/10.1145/321796.321811).
- [Winkler, String Comparator Metrics and Enhanced Decision Rules](https://www.stat.cmu.edu/NCRN/PUBLIC/RLClassFiles/HW/Winkler1990.pdf).
- [Myers, An O(ND) Difference Algorithm and Its Variations](https://publications.mpi-cbg.de/Myers_1986_6330.pdf).
- [Hyyrö, Fredriksson, and Navarro, Increased Bit-Parallelism for Approximate and Multiple String Matching](https://users.dcc.uchile.cl/~gnavarro/ps/jea06.pdf).

## License

[MIT](../LICENSE).

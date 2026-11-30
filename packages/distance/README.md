# `knotkit/distance`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/distance/)

Compare numeric vectors by coordinate difference or direction, probability distributions by information loss or event
probability gaps, and sets by exact overlap. The catalog exposes each comparison's input domain, score direction,
symmetry, and triangle-inequality guarantee.

## Install

```sh
npm install knotkit
```

Knotkit is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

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

## API

| Kind                          | Named function              | Result                                        | Symmetric | Triangle inequality |
| ----------------------------- | --------------------------- | --------------------------------------------- | --------- | ------------------- |
| `manhattan`                   | `manhattanDistance`         | Sum of absolute coordinate differences (L₁)   | Yes       | Holds               |
| `euclidean`                   | `euclideanDistance`         | Straight-line distance (L₂)                   | Yes       | Holds               |
| `squared-euclidean`           | `squaredEuclideanDistance`  | Sum of squared coordinate differences         | Yes       | Fails               |
| `mean-squared-error`          | `meanSquaredError`          | Average of squared coordinate differences     | Yes       | Fails               |
| `cosine-similarity`           | `cosineSimilarity`          | Directional similarity from −1 through 1      | Yes       | Inapplicable        |
| `cosine-distance`             | `cosineDistance`            | One minus cosine similarity                   | Yes       | Fails               |
| `kullback-leibler-divergence` | `kullbackLeiblerDivergence` | Directional relative entropy in nats          | No        | Fails               |
| `total-variation-distance`    | `totalVariationDistance`    | Largest absolute gap in event probability     | Yes       | Holds               |
| `jaccard-similarity`          | `jaccardSimilarity`         | Fraction of the union present in both sets    | Yes       | Inapplicable        |
| `jaccard-distance`            | `jaccardDistance`           | Fraction of the union present in only one set | Yes       | Holds               |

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

| Code                    | Condition                                                              |
| ----------------------- | ---------------------------------------------------------------------- |
| `INVALID_DIMENSION`     | Vector dimensions are unequal or empty                                 |
| `NON_FINITE_COORDINATE` | A numeric coordinate is missing, infinite, or NaN                      |
| `ZERO_VECTOR`           | A cosine comparison receives a zero vector                             |
| `INVALID_PROBABILITIES` | A mass is outside [0, 1] or the total is outside the allowed tolerance |

## Performance

Vector and probability comparisons take O(n) time and O(1) additional space. Jaccard visits the smaller set and takes
O(min(a.size, b.size)) membership checks and O(1) additional space. The benchmarks use seeded 768-coordinate vectors,
768-outcome distributions, and two 768-element sets with half their members in common. They also measure `Math.hypot`
with an explicit difference array and Jaccard with materialized set operations.
[Benchmark cases](./__tests__/bench/distance.bench.ts)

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

## References

- [Kullback and Leibler, On Information and Sufficiency](https://doi.org/10.1214/aoms/1177729694).
- [Kosub, A note on the triangle inequality for the Jaccard distance](https://arxiv.org/abs/1612.02696).

## License

[MIT](../LICENSE).

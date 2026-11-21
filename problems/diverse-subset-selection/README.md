# Diverse subset selection

Pick a fixed-size set of search results that balances individual quality with coverage. This private workload compares
greedy determinant selection with top-quality and uniform selection, then uses small pools to measure the effect of a
biased proposal on the full subset distribution.

## Origin

[PoolDPP](https://arxiv.org/pdf/2611.25003) weights each size-`k` subset by the determinant of its quality-scaled Gram
matrix. This workload implements the paper's greedy feature-space update and studies PoolDPP sampling through exhaustive
enumeration on integer fixtures. The search results are generated from seeded dense topic clusters.

## Usage

```ts
import { greedyDeterminantSubset } from './src'

const result = greedyDeterminantSubset(
  [
    { features: [1, 0], quality: 4 },
    { features: [1, 0], quality: 3 },
    { features: [0, 1], quality: 2 },
    { features: [0, 1], quality: 1 },
  ],
  2,
)

console.log(result.indices) // [0, 2]
console.log(result.logDeterminant) // log(8)
```

The selector accepts arrays, `Float32Array`, and `Float64Array`. It copies and normalizes nonzero, finite feature
vectors of a common dimension. Quality must be finite and nonnegative. Candidate indices come back in selection order.
Lower indices win equal computed gains. A zero quality gives zero determinant gain, and a residual length at most
`1e-10` counts as dependent. When too few usable directions remain, the selector throws
`DiverseSubsetSelectionInvalidInputError` with `INSUFFICIENT_RANK`. The empty subset has log determinant zero and
requires no feature checks.

## Selection methods

- **Top quality** sorts candidates by descending score, breaking ties by input index.
- **Uniform** uses Knotkit's seeded `sampleIndices` to draw a subset without replacement.
- **Greedy determinant** projects each candidate away from the span of results already selected. It picks the largest
  `log(quality) + log(squared residual length)` among the current residuals. It re-orthogonalizes the pivot against the
  selected basis before normalizing it and adding its gain to the log determinant. This prevents roundoff in a small
  pivot from creating a spurious direction. For `n` candidates of dimension `d` and subset size `k > 0`, selection takes
  O(n d k + n r) time and O(n d) extra space, where `r` pivots are discarded and the scan repeated after
  re-orthogonalization. [Selector](./src/greedy-determinant-subset.ts) ·
  [Paper, Appendix C, Algorithm 2](https://arxiv.org/pdf/2611.25003#page=30)

## Finite-pool probability study

The four-candidate example has two directions and cross-direction weights `8, 4, 6, 3`. A uniform pair covers both
directions with probability `2/3`. A determinant-weighted pair always covers both. The proposal draws candidates with
probabilities `(.5, .25, .125, .125)`. In a realized pool, each candidate contributes its draw count divided by its
proposal probability. The uncorrected control retains the counts and omits that division. Rank-deficient pools are
redrawn. [Paper, §§4–5](https://arxiv.org/pdf/2611.25003#page=5)

The table compares each pooled output law with the full-pool target. KL divergence is measured from the target to the
pooled law, in nats. Total variation is reported in percentage points and bounds the change in probability of any event
defined over pairs. The report enumerates all multinomial count vectors and averages their normalized subset laws.
[Quality report](./__tests__/bench/quality.ts)

| Pool draws | Rank-deficient pool | Corrected KL | Uncorrected KL | Corrected TV (pp) | Uncorrected TV (pp) |
| ---------: | ------------------: | -----------: | -------------: | ----------------: | ------------------: |
|          4 |            32.0313% |      0.04049 |        0.07473 |             13.30 |               13.75 |
|         16 |             1.0023% |      0.00576 |        0.05789 |              5.10 |               15.12 |
|         32 |             0.0100% |      0.00110 |        0.05518 |              2.19 |               15.36 |

At 32 draws, the target gives a 33.33% chance of selecting a pair that includes the fourth candidate. The corrected pool
gives that event a 35.52% chance. The 2.19-point gap attains the corrected total variation distance for this
four-candidate example.

## Correctness

The independent oracle enumerates size-`k` subsets and evaluates their Gram determinants with exact integer Bareiss
elimination. It converts the resulting rational weights to binary64 for probability calculations. The tests check pair
and triple weights, every greedy choice in 32 seeded pools, and a case where greedy scores 3 and the global optimum
scores 4. Numerically, projecting successively gives the diagonal of the QR triangular factor. The Gram determinant is
the product of those diagonal entries squared. [Subset conformance](./__tests__/dataset/subset-conformance.test.ts)

The multinomial calculation independently matches the paper's relative variance formula on pairs and triples. Its
coefficients come from `hypergeometricDistribution` because two uniform size-`k` subsets of an `N`-draw pool overlap
according to that law. A seeded goodness-of-fit check also distinguishes corrected draws from the uncorrected control.
[Pool tests](./__tests__/dataset/pool-study.test.ts) · [Paper, §5, Eq. 14](https://arxiv.org/pdf/2611.25003#page=7)

```sh
bun --bun run --filter @knotkit/problem-diverse-subset-selection test
```

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

The [fixture](./fixtures/search-pool.json) uses seed 1445 and contains 384 results across eight topics with dense
16-dimensional features. Each method picks eight results and receives only features and quality scores. Topic labels are
used to measure coverage. The uniform quality row averages 4,096 draws with seed 23773. Timing is p50 selection latency
from one Apple M1 Pro run using Bun 1.4.4, with fixture construction outside the timed calls.
[Timed cases](./__tests__/bench/diverse-subset-selection.bench.ts)

| Method             | Topics covered | Total quality | Median latency |
| ------------------ | -------------: | ------------: | -------------: |
| Top quality        |           1.00 |         7.979 |        36.1 µs |
| Uniform            |           5.28 |         6.375 |         1.2 µs |
| Greedy determinant |           8.00 |         6.451 |       279.1 µs |

The fixture deliberately gives the highest scores to one topic. The measured trade-off applies to those planted clusters
and scores.

```sh
cd problems/diverse-subset-selection
bun --bun run quality
bun --bun run bench --reporter=json --outputFile=/tmp/diverse-subset-selection.json
```

## Layout

- [Selector and projection](./src)
- [Seeded fixture and exhaustive oracles](./__tests__/support)
- [Conformance checks](./__tests__/dataset)
- [Quality and latency measurements](./__tests__/bench)

## License

[MIT](../../LICENSE).

# `@knotkit/sampling`

`@knotkit/sampling` provides deterministic collection sampling over an injected `@knotkit/prng` random source. It covers uniform subsets and pairs, constrained pairs, immutable shuffling, weighted choice, and weighted sampling without replacement from weights or log-weights.

## Install

```bash
pnpm add @knotkit/sampling @knotkit/prng
```

## Use

```ts
import { splitmix32 } from '@knotkit/prng'
import {
  sampleConstrainedPair,
  sampleIndices,
  shuffled,
  weightedChoice,
  weightedSample,
  weightedSampleFromLogWeights,
} from '@knotkit/sampling'

const random = splitmix32(42)

sampleIndices(random, 10, 3) // three distinct indices in ascending order
sampleConstrainedPair(random, {
  lowerBound: 0,
  upperExclusive: 10,
  minimumGap: 2,
  maximumGap: 4,
})
shuffled(random, ['a', 'b', 'c']) // a new array
weightedChoice(random, [1, 2, 0]) // index 0 or 1; never 2
weightedSample(random, [1, 2, 3], 2) // distinct eligible indices in ascending order
weightedSampleFromLogWeights(random, [-800, -801, -802], 2) // the same, from log-weights
```

`samplePair(random, lowerBound, upperExclusive)` is the unconstrained pair helper. It returns two distinct values in ascending order.

## Distributions

`sampleIndices` uses Floyd's algorithm to choose a uniform subset without allocating the whole population. Sorting only canonicalizes the result; it does not alter which subset was chosen. `samplePair` offsets a size-two subset into the requested range.

`sampleConstrainedPair` assigns one flat rank to every valid ascending pair, grouped by increasing gap and then by increasing first index. It samples that rank once and maps it back with a binary search. No invalid pair is clipped onto a boundary, so the maximum permitted gap receives no extra probability.

`shuffled` applies Fisher-Yates to a copy. Given independent uniform source draws, every permutation is equally likely.

`weightedChoice` maps one validated 32-bit draw across cumulative intervals proportional to the supplied weights. `weightedSample` uses Efraimidis-Spirakis logarithmic keys and retains the largest keys. Zero weights are ineligible. Comparator ties prefer the lower source index, and results are sorted by source index rather than priority-queue extraction order.

`weightedSampleFromLogWeights` takes the same keys from log-weights directly, so `weightedSampleFromLogWeights(random, weights.map(Math.log), k)` returns exactly what `weightedSample(random, weights, k)` returns for the same finite weights and source state. `-Infinity` marks an ineligible entry, mirroring a zero weight: it is skipped before its draw and can never be returned. Skipping the round trip through `Math.exp` keeps an entry eligible and separable however small its weight is, so a log-weight of `-800` is a valid input even though `Math.exp(-800)` is zero. Both functions consume exactly one draw per eligible entry, in source order.

## Complexity

| Function                       | Time                                   | Auxiliary space |
| ------------------------------ | -------------------------------------- | --------------- |
| `sampleIndices`                | O(k) expected, then O(k log k) to sort | O(k)            |
| `samplePair`                   | O(1)                                   | O(1)            |
| `sampleConstrainedPair`        | O(log(maximumGap - minimumGap + 1))    | O(1)            |
| `shuffled`                     | O(n)                                   | O(n)            |
| `weightedChoice`               | O(n)                                   | O(1)            |
| `weightedSample`               | O(n log k)                             | O(k)            |
| `weightedSampleFromLogWeights` | O(n log k)                             | O(k)            |

Here `n` is the input length and `k` is the requested sample size.

## Mutation and reproducibility

No function mutates an input array or options object. `shuffled` returns a fresh array; the subset and weighted APIs also return fresh arrays. The injected random source remains caller-owned and advances once per consumed draw, including any rejection draws performed by `uniformInt`.

Pass the same seeded source state and inputs to replay a result. Different calls sharing one stateful source consume the sequence in call order.

## Failures

Invalid sampling inputs throw `SamplingInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying `packageName: '@knotkit/sampling'`, `_tag: 'InvalidInputError'`, and one of the codes in `SAMPLING_INVALID_INPUT_ERROR_CODES`:

- `INVALID_POPULATION_SIZE` for a population outside `0..2^32` or a non-safe integer.
- `INVALID_SAMPLE_SIZE` for a non-safe, negative, oversized, or out-of-domain sample size.
- `INVALID_RANGE` for unsupported pair bounds or more than 2^32 valid constrained pairs.
- `INVALID_GAP` for a gap interval that cannot fit the requested range.
- `INVALID_WEIGHT` for a negative or non-finite weight.
- `INVALID_LOG_WEIGHT` for a log-weight that is `NaN` or `+Infinity`. `-Infinity` is valid and marks an ineligible entry.
- `ZERO_TOTAL_WEIGHT` when weighted choice has no positive candidate.
- `INSUFFICIENT_POSITIVE_WEIGHT` when a weighted sample requests more indices than there are positive weights, or, from log-weights, more than there are finite entries. A finite log-weight is a positive weight.

Every consumed random value is validated by `@knotkit/prng`. A source value outside `[0, 1)` surfaces that package's `PrngInvalidInputError` with code `INVALID_SOURCE_VALUE`; it is not relabeled.

## References

- [The source sampling implementation at commit `76c13d207cb52e7a3d2dfb1a90d490deb38856d5`](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/sampling.h), the provenance for the Floyd, pair, and weighted-sampling ideas.
- [Robert Floyd's tiny and beautiful sampling algorithm](https://www.nowherenearithaca.com/2013/05/robert-floyds-tiny-and-beautiful.html), Jon Bentley's presentation of Floyd's O(k)-space subset algorithm.
- [Weighted random sampling with a reservoir](https://www.sciencedirect.com/science/article/pii/S002001900500298X), the 2006 paper by Pavlos S. Efraimidis and Paul G. Spirakis.
- [Stochastic Beams and Where to Find Them](https://arxiv.org/abs/1903.06059), the 2019 paper by Wouter Kool, Herke van Hoof, and Max Welling, which defines Gumbel-top-k over log-weights in `ℝ ∪ {-∞}`, where `-∞` marks an entry that can never be selected.

## License

`@knotkit/sampling` is available under the [MIT License](./LICENSE).

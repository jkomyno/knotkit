# `@knotkit/sampling`

[![npm version](https://img.shields.io/npm/v/@knotkit/sampling?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/sampling)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/sampling?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fsampling)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fsampling&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fsampling)

`@knotkit/sampling` provides deterministic collection sampling over an injected `@knotkit/prng` random source. It covers
uniform subsets and pairs, constrained pairs, immutable shuffling, weighted choice, weighted sampling without
replacement from weights or log-weights, and a stateful reservoir sampler for streams whose length is not known in
advance.

## Install

```bash
bun add @knotkit/sampling @knotkit/prng
```

## Use

```ts
import { splitmix32 } from '@knotkit/prng'
import {
  reservoirSampler,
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

const sampler = reservoirSampler<number>(random, 3)
sampler.addAll([1, 2, 3, 4, 5])
sampler.snapshot() // three of the five values, each retained with probability 3/5
```

`samplePair(random, lowerBound, upperExclusive)` is the unconstrained pair helper. It returns two distinct values in
ascending order.

## API

Every function takes the `RandomSource` from `@knotkit/prng` as its first argument. No function creates or owns a random
source, and none mutates an input array or options object.

| Function                                              | Returns                     | Time                                          | Auxiliary space |
| ----------------------------------------------------- | --------------------------- | --------------------------------------------- | --------------- |
| `sampleIndices(random, populationSize, sampleSize)`   | `readonly number[]`         | O(k) expected, then O(k log k) to sort        | O(k)            |
| `samplePair(random, lowerBound, upperExclusive)`      | `readonly [number, number]` | O(1)                                          | O(1)            |
| `sampleConstrainedPair(random, options)`              | `readonly [number, number]` | O(log(maximumGap - minimumGap + 1))           | O(1)            |
| `shuffled(random, values)`                            | `readonly T[]`              | O(n)                                          | O(n)            |
| `weightedChoice(random, weights)`                     | `number`                    | O(n)                                          | O(1)            |
| `weightedSample(random, weights, sampleSize)`         | `readonly number[]`         | O(n log k)                                    | O(k)            |
| `weightedSampleFromLogWeights(random, logWeights, k)` | `readonly number[]`         | O(n log k)                                    | O(k)            |
| `reservoirSampler(random, capacity)`                  | `ReservoirSampler<T>`       | O(1) amortized per `add`, O(k) per `snapshot` | O(k)            |

Here `n` is the input length and `k` is the requested sample size, or, for `reservoirSampler`, its capacity.

`ConstrainedPairOptions` carries `lowerBound`, `upperExclusive`, `minimumGap`, and `maximumGap`, all inclusive of the
gap interval's endpoints. Index results are always returned in ascending source order rather than in the order they were
drawn, so a result is canonical and comparable across runs.

`ReservoirSampler<T>` is the one stateful value in the package. Its type parameter is invariant — the sampler both
consumes and produces `T` — and its callable members are declared as `readonly` arrow properties so they stay strictly
contravariant.

| Member           | Description                                                             | Complexity     |
| ---------------- | ----------------------------------------------------------------------- | -------------- |
| `kind`           | Implementation discriminant, `'reservoir-sampler'`                      | O(1)           |
| `capacity`       | The maximum number of retained values                                   | O(1)           |
| `add(value)`     | Observes one stream value, retaining it with probability `capacity / n` | O(1) amortized |
| `addAll(values)` | Observes every value of an iterable in order, as repeated `add` calls   | O(1) per value |
| `seenCount()`    | The number of values observed so far                                    | O(1)           |
| `snapshot()`     | A fresh copy of the retained values in slot order                       | O(capacity)    |

`add` consumes no draw while the reservoir fills and exactly one draw per value after that; a sampler of capacity zero
never draws. `snapshot()` consumes no draw, leaves the sampler unchanged, and hands back an array the caller may mutate
freely; the retained values themselves are held by reference and never cloned. Slot order is deterministic under replay
but is neither stream order nor a uniformly random order — pass the snapshot through `shuffled` when a random order
matters.

## Errors

Invalid sampling inputs throw `SamplingInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying
`packageName: '@knotkit/sampling'`, `_tag: 'InvalidInputError'`, and one of the codes in
`SAMPLING_INVALID_INPUT_ERROR_CODES`. `SamplingErrorCode` is the package-wide union, which is currently identical
because sampling has no parse errors.

```ts
import { splitmix32 } from '@knotkit/prng'
import { SamplingInvalidInputError, weightedChoice } from '@knotkit/sampling'

try {
  weightedChoice(splitmix32(42), [0, 0])
} catch (error) {
  if (error instanceof SamplingInvalidInputError) {
    error.code // 'ZERO_TOTAL_WEIGHT'
  }
}
```

- `INVALID_POPULATION_SIZE` for a population outside `0..2^32` or a non-safe integer.
- `INVALID_SAMPLE_SIZE` for a non-safe, negative, oversized, or out-of-domain sample size.
- `INVALID_RANGE` for unsupported pair bounds or more than 2^32 valid constrained pairs.
- `INVALID_GAP` for a gap interval that cannot fit the requested range.
- `INVALID_WEIGHT` for a negative or non-finite weight.
- `INVALID_LOG_WEIGHT` for a log-weight that is `NaN` or `+Infinity`. `-Infinity` is valid and marks an ineligible
  entry.
- `ZERO_TOTAL_WEIGHT` when weighted choice has no positive candidate.
- `INSUFFICIENT_POSITIVE_WEIGHT` when a weighted sample requests more indices than there are positive weights, or, from
  log-weights, more than there are finite entries. A finite log-weight is a positive weight.
- `INVALID_CAPACITY` for a reservoir capacity that is not a safe integer in `0..2^32 - 1`. It is checked before the
  source is ever called.
- `STREAM_LIMIT_EXCEEDED` when a reservoir sampler has already observed 2^32 values. The slot draw for the `n`-th value
  asks `uniformInt` for a bound of `n`, so the stream ceiling is the same 2^32 that `sampleIndices` accepts as a
  population. The sampler stays consistent and its snapshot stays valid.

Every consumed random value is validated by `@knotkit/prng`. A source value outside `[0, 1)` surfaces that package's
`PrngInvalidInputError` with code `INVALID_SOURCE_VALUE`; it is not relabeled.

## Performance

Run the sampling benchmarks with:

```bash
bun --bun run --filter @knotkit/sampling bench
```

These figures are historical. Re-run the command on the target hardware before using them for a runtime decision. Inputs
are deterministic: payloads and weights are built with a seeded `splitmix32` outside the timed bodies, and every timed
body draws from a seeded source. Each number is the fastest measured sample, in milliseconds. Speed varies by machine.

There is no third-party competitor here; the baselines are the alternatives a caller would otherwise write by hand. The
shuffle baseline is `map` to a random key, `toSorted`, `map` back. The subset baseline is a full shuffle followed by
`slice(0, k)`.

| Workload, N = 100,000                       | This package | Hand-rolled baseline |
| ------------------------------------------- | ------------ | -------------------- |
| `shuffled`                                  | 2.333        | 15.754               |
| `sampleIndices`, k = 1,000                  | 0.093        | 2.396                |
| `weightedChoice`, one index                 | 0.145        | —                    |
| `weightedSample`, k = 1,000                 | 3.661        | —                    |
| `weightedSampleFromLogWeights`, k = 1,000   | 3.204        | —                    |
| `reservoirSampler`, capacity 16, whole pass | 2.633        | —                    |

Fisher-Yates beats sort-by-random-key by roughly 7x at this size, and Floyd's subset algorithm beats shuffle-and-take by
roughly 25x because it never touches the whole population. `weightedSampleFromLogWeights` is slightly faster than
`weightedSample` on the same distribution: it skips one `Math.log` per eligible entry, which is the only difference
between the two key computations. Reservoir cost is dominated by the per-value draw rather than by capacity, so capacity
16 and capacity 1,024 land within a percent of each other over a 100,000-value stream; at 1,000 values the small
capacity is slower per value, because it fills early and then draws for every remaining value. `samplePair` and
`sampleConstrainedPair` are both O(1) per draw and stay within about 20% of each other over 10,000 draws, the
constrained form paying for its rank binary search.

## How it works

### Distributions

`sampleIndices` uses Floyd's algorithm to choose a uniform subset without allocating the whole population. Sorting only
canonicalizes the result; it does not alter which subset was chosen. `samplePair` offsets a size-two subset into the
requested range.

`sampleConstrainedPair` assigns one flat rank to every valid ascending pair, grouped by increasing gap and then by
increasing first index. It samples that rank once and maps it back with a binary search. No invalid pair is clipped onto
a boundary, so the maximum permitted gap receives no extra probability.

`shuffled` applies Fisher-Yates to a copy. Given independent uniform source draws, every permutation is equally likely.

`weightedChoice` maps one validated 32-bit draw across cumulative intervals proportional to the supplied weights,
scaling by the largest weight so the cumulative sum stays finite without changing the distribution. `weightedSample`
uses Efraimidis-Spirakis logarithmic keys and retains the largest keys in a bounded min priority queue. Zero weights are
ineligible. Comparator ties prefer the lower source index, and results are sorted by source index rather than
priority-queue extraction order.

`weightedSampleFromLogWeights` takes the same keys from log-weights directly, so
`weightedSampleFromLogWeights(random, weights.map(Math.log), k)` returns exactly what
`weightedSample(random, weights, k)` returns for the same finite weights and source state. `-Infinity` marks an
ineligible entry, mirroring a zero weight: it is skipped before its draw and can never be returned. Skipping the round
trip through `Math.exp` keeps an entry eligible and separable however small its weight is, so a log-weight of `-800` is
a valid input even though `Math.exp(-800)` is zero. Both functions consume exactly one draw per eligible entry, in
source order.

`reservoirSampler` keeps a bounded uniform sample of a stream whose length is not known in advance. Vitter's Algorithm R
fills the reservoir with the first `capacity` values, then gives the `n`-th value after that a `capacity / n` chance of
replacing a uniformly drawn slot. After `n >= capacity` observed values, every one of them is retained with probability
`capacity / n`, and the sampler never holds more than `capacity` of them.

### Mutation and reproducibility

No function mutates an input array or options object. `shuffled` returns a fresh array; the subset and weighted APIs
also return fresh arrays. The injected random source remains caller-owned and advances once per consumed draw, including
any rejection draws performed by `uniformInt`.

`reservoirSampler` is the one mutable value in the package: it holds its slots and its observed count in closure scope.
`snapshot()` copies, so it consumes no draw, leaves the sampler unchanged, and hands back an array the caller may mutate
freely; the retained values themselves are held by reference and never cloned. When `add` throws, the failing value was
not observed, so `seenCount()` and `snapshot()` are left as they were.

Pass the same seeded source state and inputs to replay a result. Different calls sharing one stateful source consume the
sequence in call order. Replaying the same values against the same source state reproduces every reservoir replacement
and every snapshot.

## References

- [The source sampling implementation at commit `76c13d207cb52e7a3d2dfb1a90d490deb38856d5`](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/sampling.h),
  the provenance for the Floyd, pair, and weighted-sampling ideas.
- [Robert Floyd's tiny and beautiful sampling algorithm](https://www.nowherenearithaca.com/2013/05/robert-floyds-tiny-and-beautiful.html),
  Jon Bentley's presentation of Floyd's O(k)-space subset algorithm.
- [Weighted random sampling with a reservoir](https://www.sciencedirect.com/science/article/pii/S002001900500298X), the
  2006 paper by Pavlos S. Efraimidis and Paul G. Spirakis.
- [Random sampling with a reservoir](https://doi.org/10.1145/3147.3165), the 1985 paper by Jeffrey S. Vitter, whose
  Algorithm R `reservoirSampler` implements.
- [Reservoir-sampling algorithms of time complexity O(n(1 + log(N/n)))](https://doi.org/10.1145/198429.198435), the 1994
  paper by Kim-Hung Li. Its skip-based Algorithm L is deliberately not implemented: it pays off only when the per-item
  cost is dominated by the rejected draws Algorithm R performs, which no consumer has measured here.
- [Stochastic Beams and Where to Find Them](https://arxiv.org/abs/1903.06059), the 2019 paper by Wouter Kool, Herke van
  Hoof, and Max Welling, which defines Gumbel-top-k over log-weights in `ℝ ∪ {-∞}`, where `-∞` marks an entry that can
  never be selected.

## License

`@knotkit/sampling` is available under the [MIT License](./LICENSE).

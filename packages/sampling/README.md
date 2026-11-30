# `knotkit/sampling`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/sampling&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fsampling)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/sampling/)

`knotkit/sampling` draws random subsets, pairs, shuffles, and weighted picks from a seeded `knotkit/prng` source, so the
same seed replays the same result. It also ships a reservoir sampler for streams whose length is not known in advance.

Use it wherever a simulation, test generator, or heuristic search needs reproducible randomness: Floyd subset sampling,
Fisher-Yates shuffling, Efraimidis-Spirakis weighted sampling, and Vitter's Algorithm R all sit behind one small API.

## Install

```bash
npm install knotkit
```

`knotkit/sampling` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { splitmix32 } from 'knotkit/prng'
import { sampleIndices, shuffled, weightedChoice } from 'knotkit/sampling'

const random = splitmix32(42)

sampleIndices(random, 10, 3) // three distinct indices in ascending order
shuffled(random, ['a', 'b', 'c']) // a new array; the input is untouched
weightedChoice(random, [1, 2, 0]) // index 0 or 1; never 2
```

Keep a bounded uniform sample of a stream with `reservoirSampler`:

```ts
import { splitmix32 } from 'knotkit/prng'
import { reservoirSampler } from 'knotkit/sampling'

const sampler = reservoirSampler<number>(splitmix32(42), 3)
sampler.addAll([1, 2, 3, 4, 5])
sampler.snapshot() // three of the five values, each retained with probability 3/5
```

### Demo

See how relative weights and zero-weight items shape the sample over repeated draws.

Run from a repository checkout.

```sh
bun run demo:sampling
```

![Observed pick shares plotted against the shares the weights 1, 2, 7, and 0 predict. All four points sit on the diagonal: 9.9%, 20.7%, 69.4%, and 0%.](./figures/weighted-draws.png)

Use `weightedChoice` for individual draws by relative weight. Across 4,000 draws with seed 42 the observed shares track
the expected proportions, and the zero-weight item stays ineligible. Use `weightedSample` when the selected items must
be distinct.

![Retention of each of 12 arrival positions in a three-slot reservoir, minus the expected 25%. All 12 deviations fall within two standard deviations, about 1.4 percentage points.](./figures/reservoir-draws.png)

Use a reservoir when the stream length is unknown. The second simulation repeats a 12-item stream 4,000 times with seed
42 and plots each position's retention minus the expected 3/12, against the binomial noise band for 4,000 runs.

## API

Every function takes the `RandomSource` from `knotkit/prng` as its first argument. No function creates or owns a random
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

Pair helpers return two distinct values in ascending order. `ConstrainedPairOptions` carries `lowerBound`,
`upperExclusive`, `minimumGap`, and `maximumGap`, all inclusive of the gap interval's endpoints. Index results are
always returned in ascending source order rather than in the order they were drawn.

Zero weights and `-Infinity` log-weights mark ineligible entries that can never be returned. Both weighted-sample
functions consume exactly one draw per eligible entry, in source order, and
`weightedSampleFromLogWeights(random, weights.map(Math.log), k)` returns exactly what
`weightedSample(random, weights, k)` returns for the same finite weights and source state.

`ReservoirSampler<T>` is the one stateful value in the package:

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
matters. When `add` throws, the failing value was not observed, so `seenCount()` and `snapshot()` are left as they were.

## Errors

Invalid inputs throw `SamplingInvalidInputError`, an `InvalidInputError` from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit) carrying `moduleName: 'knotkit/sampling'` and a code from
`SAMPLING_INVALID_INPUT_ERROR_CODES`; `SAMPLING_ERROR_CODES` and `SamplingErrorCode` are the package-wide aggregates.

```ts
import { splitmix32 } from 'knotkit/prng'
import { isInvalidInputError } from 'knotkit/errors'
import { weightedChoice } from 'knotkit/sampling'

try {
  weightedChoice(splitmix32(42), [0, 0])
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/sampling') {
    error.code // 'ZERO_TOTAL_WEIGHT'
  }
}
```

| Class                       | Code                           | Thrown when                                                                                                     |
| --------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `SamplingInvalidInputError` | `INVALID_POPULATION_SIZE`      | A population outside `0..2^32` or a non-safe integer                                                            |
| `SamplingInvalidInputError` | `INVALID_SAMPLE_SIZE`          | A non-safe, negative, oversized, or out-of-domain sample size                                                   |
| `SamplingInvalidInputError` | `INVALID_RANGE`                | Unsupported pair bounds, or more than 2^32 valid constrained pairs                                              |
| `SamplingInvalidInputError` | `INVALID_GAP`                  | A gap interval that cannot fit the requested range                                                              |
| `SamplingInvalidInputError` | `INVALID_WEIGHT`               | A negative or non-finite weight                                                                                 |
| `SamplingInvalidInputError` | `INVALID_LOG_WEIGHT`           | A log-weight that is `NaN` or `+Infinity`; `-Infinity` is valid and marks an ineligible entry                   |
| `SamplingInvalidInputError` | `ZERO_TOTAL_WEIGHT`            | Weighted choice has no positive candidate                                                                       |
| `SamplingInvalidInputError` | `INSUFFICIENT_POSITIVE_WEIGHT` | A weighted sample requests more indices than there are positive weights, or finite log-weights                  |
| `SamplingInvalidInputError` | `INVALID_CAPACITY`             | A reservoir capacity that is not a safe integer in `0..2^32 - 1`; checked before the source is called           |
| `SamplingInvalidInputError` | `STREAM_LIMIT_EXCEEDED`        | A reservoir sampler has already observed 2^32 values; the sampler stays consistent and its snapshot stays valid |

A source value outside `[0, 1)` surfaces `knotkit/prng`'s `PrngInvalidInputError` with code `INVALID_SOURCE_VALUE`; it
is not relabeled.

## Performance

These figures are historical; re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`
from `packages/sampling` on the target hardware before using them for a runtime decision. Each number is the fastest
measured sample, in milliseconds. The baselines are the alternatives a caller would otherwise write by hand:
sort-by-random-key for the shuffle, and shuffle-then-`slice` for the subset.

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
`weightedSample` because it skips one `Math.log` per eligible entry. Reservoir cost is dominated by the per-value draw
rather than by capacity.

## How it works

### Distributions

`sampleIndices` uses Floyd's algorithm to choose a uniform subset without allocating the whole population; sorting only
canonicalizes the result. `samplePair` offsets a size-two subset into the requested range. `sampleConstrainedPair`
assigns one flat rank to every valid ascending pair, grouped by increasing gap and then by increasing first index,
samples that rank once, and maps it back with a binary search, so the maximum permitted gap receives no extra
probability. `shuffled` applies Fisher-Yates to a copy.

`weightedChoice` maps one validated 32-bit draw across cumulative intervals proportional to the supplied weights,
scaling by the largest weight so the cumulative sum stays finite. `weightedSample` uses Efraimidis-Spirakis logarithmic
keys and retains the largest keys in a bounded min priority queue; ties prefer the lower source index.
`weightedSampleFromLogWeights` takes the same keys from log-weights directly, skipping the round trip through
`Math.exp`, so a log-weight of `-800` stays eligible and separable even though `Math.exp(-800)` is zero.

`reservoirSampler` implements Vitter's Algorithm R: it fills the reservoir with the first `capacity` values, then gives
the `n`-th value after that a `capacity / n` chance of replacing a uniformly drawn slot.

### Mutation and reproducibility

Every function returns a fresh array and leaves its inputs unchanged. The injected random source remains caller-owned
and advances once per consumed draw, including any rejection draws performed by `uniformInt`. Pass the same seeded
source state and inputs to replay a result; different calls sharing one stateful source consume the sequence in call
order.

Seeded integration tests compare shuffles with the exact permutation and cycle-count distributions, subset draws with
the hypergeometric distribution, and weighted choices with occupancy and frequency distributions. Run
`bun --bun run --filter knotkit test:integration sampling/`. [Statistical suites](./__tests__/integration)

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

`knotkit/sampling` is available under the [MIT License](../LICENSE).

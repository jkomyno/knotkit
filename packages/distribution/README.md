# `knotkit/distribution`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/distribution/)

Evaluate named probability distributions, look up quantiles, calculate raw moments, and draw values with a seed you
supply. Provide a probability table or your own callbacks to use the same operations with a caller-defined distribution.

## Install

```bash
npm install knotkit
```

`knotkit/distribution` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { Probability, poissonDistribution } from 'knotkit/distribution'
import { splitmix32 } from 'knotkit/prng'

const calls = poissonDistribution({ mean: 3 })
const atMostFive = calls.cumulativeProbability(5)
const firstCutoff = calls.quantile(atMostFive)
const percentile95 = calls.quantile(Probability.make(0.95))
const nextCount = calls.draw(splitmix32(20261119))
```

Create a `Probability` at the input boundary with `Probability.make(p)`. Probability outputs carry that type and can
flow directly into a quantile or any other probability input. `isProbabilityVector(values)` applies the probability
table's mass rule without building a distribution, so a caller can reject a row with its own error.

## Terms

- **Distribution**: a probability model over numeric outcomes, built by a factory such as `poissonDistribution`.
- **Support**: the closed bounds `support.lowerBound` and `support.upperBound` that contain every possible outcome. An
  unbounded end is infinite.
- **Point mass**: a distribution whose support is a single value, such as a Poisson distribution with mean zero.
- **Mass and density**: `probability(x)` is the probability of exactly `x` under a discrete distribution. `density(x)`
  is the probability per unit length at `x` under a continuous distribution.
- **Cumulative probability (CDF)**: `cumulativeProbability(x)`, the probability of an outcome at or below `x`.
- **Survival probability**: `survivalProbability(x)`, the probability of an outcome strictly above `x`.
- **Quantile**: `quantile(p)`, the first support value whose cumulative probability reaches `p`.
- **Raw moment**: `rawMoment(order)`, the expected value of the outcome raised to `order`.
- **`Probability`**: a number in [0, 1] branded by `Probability.make`, so an unchecked number cannot reach a probability
  input.
- **Layout**: one distribution family, selected by its `kind` from a `__*_LAYOUTS` table.

## Choose an implementation

| Factory                        | Use when                                                                    | Parameters                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `poissonDistribution`          | You count independent events in a fixed interval at a known rate            | `mean` in [0, 100,000]                                                                                            |
| `binomialDistribution`         | You count successes in a fixed number of independent trials                 | `trials` up to 200,000 and a branded `successProbability`                                                         |
| `geometricDistribution`        | You count failures before the first success                                 | Branded `successProbability` in [1e-8, 1]                                                                         |
| `hypergeometricDistribution`   | You count successes in a sample drawn without replacement                   | Nonnegative `populationSize` up to 100,000 and nonnegative `successCount` and `sampleSize` within it              |
| `probabilityTableDistribution` | You have an ordered list of finite outcome values and masses                | Strictly increasing `values` and branded `probabilities`                                                          |
| `normalDistribution`           | A real-valued quantity is symmetric around its mean with normal tails       | `mean` in [−1e6, 1e6] and positive `standardDeviation` up to 1e6                                                  |
| `logNormalDistribution`        | A positive quantity has a normal natural logarithm                          | `logMean` in [−100, 100] and positive `logStandardDeviation` up to 10                                             |
| `gammaDistribution`            | You model a positive waiting time with a gamma shape and rate               | `shape` in [0.001, 100,000] and `rate` in [1e-300, 100,000]                                                       |
| `exponentialDistribution`      | You model a memoryless waiting time                                         | `rate` in [1e-300, 100,000]                                                                                       |
| `chiSquaredDistribution`       | You evaluate a sum of squared standard normals or a chi-squared statistic   | `degreesOfFreedom` in [0.002, 200,000]                                                                            |
| `betaDistribution`             | You model a continuous quantity on [0, 1] with two shape parameters         | `alpha` and `beta` each in [0.001, 100,000]                                                                       |
| `studentTDistribution`         | You model a mean estimated from few samples or a heavy-tailed real quantity | `degreesOfFreedom` in [0.1, 100,000]                                                                              |
| `fDistribution`                | You compare two variance estimates or an ANOVA statistic                    | `numeratorDegreesOfFreedom` and `denominatorDegreesOfFreedom` each in [0.1, 100,000]                              |
| `uniformDistribution`          | All values in a finite interval have equal density                          | Finite `lowerBound < upperBound`                                                                                  |
| `customDiscreteDistribution`   | You have a mass function on integer outcomes                                | `lowerBound`, `upperBound`, `probability`, and `cumulativeProbability` for infinite upper support                 |
| `customContinuousDistribution` | You have a CDF and density for a distribution on an interval                | `lowerBound`, `upperBound`, `cumulativeProbability`, `density`, and optional `survivalProbability` and `quantile` |

Gamma and exponential use rates. For SciPy's `scale`, pass its reciprocal. The geometric outcome matches R's count of
failures and corresponds to SciPy's `geom` with `loc: -1`. The log-normal options apply to the logarithm of the value,
as with R's `meanlog` and `sdlog`. SciPy uses the log standard deviation as `s` and `Math.exp(logMean)` as `scale`. The
hypergeometric options map to SciPy's `M`, `n`, and `N`, in order. Student's t takes SciPy's `df`. The F distribution
takes SciPy's `dfn` and `dfd`, in order. One degree of freedom makes Student's t the Cauchy distribution.

`__DISCRETE_DISTRIBUTION_LAYOUTS`, `__CONTINUOUS_DISTRIBUTION_LAYOUTS`, and `__CUSTOM_DISTRIBUTION_LAYOUTS` pair each
kind with its parameter type. The corresponding frozen `*_KINDS` arrays enumerate the tables. Named distributions and
probability tables can be reconstructed from their `kind` and `parameters`. Custom parameters carry function references
and can be reused in memory.

### Demo

Compare what each model predicts when you change how you sample, count events, or measure a quantity.

Run from a repository checkout.

```sh
bun run demo:distribution
```

The figures evaluate Knotkit's mass and density methods at fixed inputs.

![Binomial and hypergeometric probability masses for 10 draws. Without replacement the variance falls from 2.10 to 1.11 and no count exceeds 6.](./figures/finite-draws.png)

**Sampling a finite population.** Compare 10 independent draws at probability 0.3 with 10 draws without replacement from
20 items containing 6 successes. Both models average 3 successes. Their variances are 2.10 and 1.11, respectively, and
the hypergeometric mass stops at 6 because only 6 successes exist.

![Poisson and geometric masses with the same mean of 3. Poisson mass peaks at 2 and 3 calls; geometric mass is highest at zero misses and has four times the variance.](./figures/event-counts.png)

**Counting events and failures.** Use Poisson for calls per minute and geometric for misses before the first hit. Both
models here average 3, yet the geometric variance is 12 against 3 for Poisson.

![Cumulative probability of the first and third arrival. The first arrival has a median wait of 0.69 minutes; the third, 2.67 minutes.](./figures/waiting-times.png)

**Waiting for arrivals.** Use exponential for the first arrival and gamma with shape 3 for the third arrival in a
Poisson process with rate 1 per minute. The cumulative curves cross one half at the median waits.

![Normal density is symmetric around zero. Log-normal density is positive and right-skewed. The chi-squared density for four squared normals has its mean of 4 above its median of 3.36.](./figures/measurement-models.png)

**Modeling measurements.** Use normal for symmetric measurement errors, log-normal for positive skewed latencies with
normal logarithms, and chi-squared for a sum of squared standard normals.

![Beta(2, 5) density peaks at 0.2 while the uniform density stays flat at 1. Their cumulative curves show 89% of beta values below 0.5, against 50% for the uniform.](./figures/bounded-values.png)

**Modeling bounded values.** Use uniform when every interval of the same length is equally likely. Use beta when a rate
on [0, 1] favors part of that interval.

![Four panels. A probability table puts the most mass on a payout of 0 but has a mean of 1.1. A custom discrete mass function over five counts has mean 2. A custom continuous density 2x rises toward one, and its CDF x squared reaches one half at 0.71.](./figures/custom-models.png)

**Supplying your own model.** Use a probability table for known payout masses, a custom discrete distribution when you
have a count mass function, and a custom continuous distribution when you have a density and CDF, such as a bounded
triangular model.

## API

Every factory returns a `kind`, its captured `parameters`, and closed `support` bounds. The returned object is
`readonly` in its types and is not frozen at runtime; writing to it or to its `parameters` is unsupported. Discrete
distributions expose `probability(x)` and `logProbability(x)`. Continuous distributions expose `density(x)` and
`logDensity(x)`. All expose `cumulativeProbability(x)`, `survivalProbability(x)`, `quantile(p)`, and `draw(random)`.
Named distributions and probability tables also expose `mean`, `variance`, and `rawMoment(order)` for integer orders
from zero through `DISTRIBUTION_MAX_MOMENT_ORDER`. Moment zero is one. Moment one equals the mean. Values beyond
binary64's magnitude range return an infinity.

Cumulative probability is P(X ≤ x), and survival probability is P(X > x). Off-support masses and densities are zero,
with logarithm `-Infinity`. Integer-lattice distributions evaluate the CDF at `Math.floor(x)` and return zero mass at
fractional points. Probability tables accept noninteger outcome values. Continuous densities at finite endpoints take
their interior limits, which can be infinite.

Where a moment does not exist, the value says so. Student's t has `mean` `NaN` up to one degree of freedom and
`variance` `Infinity` above one and up to two (`NaN` at or below one). The F distribution has `mean` `Infinity` up to
two denominator degrees, `variance` `Infinity` above two and up to four, and `NaN` at or below two. An even Student's t
moment or any F moment of order at least half the denominator degrees is `Infinity`; an odd Student's t moment of order
at least the degrees of freedom is `NaN`.

The endpoint probabilities zero and one select the support bounds. For probability tables the bounds are the first and
last positive masses. In a discrete quantile search the first outcome whose public CDF reaches the original `p` wins.
Equal rounded CDF values select the first outcome in that plateau, so a CDF-to-quantile round trip can return an earlier
value. In binary64, `1 - 1e-20` rounds to one and selects the upper endpoint.

Probability tables preserve the supplied masses. The compensated total must be within `PROBABILITY_TABLE_SUM_TOLERANCE`
of one. The stored CDF reaches one at the final positive outcome, and survival uses its own tail sum. Custom discrete
survival sums the upper side of a finite support. On infinite upper support it uses the complement of the supplied CDF.
Custom continuous survival uses its callback when supplied and uses the complement of its CDF otherwise. The quantile of
a non-monotone custom CDF is unspecified.

## Sample statistics

Describe observed numbers with plain functions over a `NumericSample`, a number array or typed array. None mutates its
input, and each rejects empty or non-finite values.

```ts
import { histogram, median, pearsonCorrelation, sampleQuantile, sampleVariance } from 'knotkit/distribution'

const latencies = [12, 15, 11, 90, 14, 13]
median(latencies) // 13.5
sampleQuantile(latencies, 0.95) // type 7, as NumPy, SciPy, and R
sampleVariance(latencies, { degreesOfFreedomCorrection: 0 }) // population variance
histogram(latencies, { bins: 4 }) // { counts, edges }
pearsonCorrelation([1, 2, 3], [2, 4, 7])
```

- `sampleMean(values)` is a running mean, so large values cannot overflow a sum.
- `sampleVariance(values, options?)` and `covariance(first, second, options?)` use Welford's one-pass updates. The
  divisor is `length - degreesOfFreedomCorrection`, default `1` (unbiased); `0` gives the population form.
- `median(values)` and `sampleQuantile(values, probability)` sort a copy and interpolate linearly (type 7), so `median`
  equals `sampleQuantile(values, 0.5)`.
- `histogram(values, { bins })` spans the sample's range; `{ edges }` takes strictly increasing edges and ignores values
  outside them. Bins are half-open `[edge[i], edge[i + 1])` and the last bin is closed, as `np.histogram`. A constant
  sample is widened by 0.5 on each side.
- `pearsonCorrelation(first, second)` clamps `r` to [-1, 1] and rejects a constant sample with `ZERO_VARIANCE`.

## Errors

Use the `code` on a `DistributionInvalidInputError` to distinguish these failures. Its `moduleName` is
`'knotkit/distribution'`.

| Code                     | Condition                                                                     |
| ------------------------ | ----------------------------------------------------------------------------- |
| `INVALID_PARAMETER`      | A factory parameter lies outside its domain                                   |
| `INVALID_ARGUMENT`       | An evaluation point is `NaN` or not a number                                  |
| `INVALID_PROBABILITY`    | `Probability.make` or `quantile` receives a value outside [0, 1]              |
| `INVALID_MOMENT_ORDER`   | A requested moment order is outside the supported integer range               |
| `INVALID_TABLE`          | A probability table has invalid rows or total mass                            |
| `INVALID_CALLBACK_VALUE` | A custom callback returns a value outside its range                           |
| `QUANTILE_NOT_BRACKETED` | A custom CDF fails to reach the requested probability on its support          |
| `INVALID_SAMPLE`         | A sample is empty, too short, mismatched in length, or has a non-finite value |
| `ZERO_VARIANCE`          | A correlation is requested over a constant sample                             |

Each message names where the failure happened, what is accepted, and what was received. A member call reads
`poisson.quantile: p must be in [0, 1], received 1.5`, and a factory call reads
`poissonDistribution: mean must be a finite number in [0, 100000], received -1`.

An invalid draw from `RandomSource` surfaces `PrngInvalidInputError` with `INVALID_SOURCE_VALUE`.

## Performance

All draws use the caller's source. Equal seeds replay on the same engine build and platform. One differing comparison or
inversion result can change how much randomness rejection consumes, and sequences on another engine may diverge after
that point.

| Draw                                                                                             | 32-bit words                                                                   |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Normal, log-normal, exponential, uniform, geometric, probability table, and custom distributions | Two                                                                            |
| Poisson                                                                                          | Two below mean 10, variable at or above 10                                     |
| Binomial                                                                                         | Two below ten expected outcomes of the less likely outcome, variable otherwise |
| Hypergeometric                                                                                   | Two within nine draws of zero or the full population, variable otherwise       |
| Gamma, chi-squared, beta, Student's t, and F                                                     | Variable                                                                       |

Discrete point masses use two words. Uniform draws include the lower bound and exclude the upper bound, including on an
interval between adjacent floats. Run
`bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/distribution` to
exercise both sides of the rejection thresholds. [Benchmark cases](./__tests__/bench/distribution.bench.ts)

## How it works

Loader's saddle-point formula preserves log masses when large factorial terms would cancel. Incomplete-gamma and
incomplete-beta routines evaluate the smaller tail by a series or continued fraction. Direct normal tail approximations
preserve small probabilities. Continuous quantiles use closed forms, Wichura's inverse normal, or a bracketed solver
with safeguarded derivative steps. Discrete factorial moments convert to raw moments with the Stirling numbers of the
second kind.

Two 32-bit words produce an open uniform with 52 bits of precision for inversion. Larger discrete samplers use
transformed rejection or ratio of uniforms. Gamma and chi-squared use Marsaglia–Tsang rejection, beta and F draw from
gammas, and Student's t divides a normal by the square root of a scaled chi-squared draw. Small-shape draws operate in
log space where exponentiating an intermediate gamma could underflow. High-precision references cover masses, densities,
tails, and quantiles. The hypothesis-test integration suite checks seeded draws against their distributions and tests
shifted-parameter controls. [Reference fixture provenance](./__tests__/fixtures/PROVENANCE.md) ·
[Sampler-fit tests](../hypothesis-test/__tests__/integration/distribution-samplers.test.ts)

## References

- [Fast and Accurate Computation of Binomial Probabilities](https://www.r-project.org/doc/reports/CLoader-dbinom-2002.pdf)
- [NIST DLMF, incomplete gamma and beta functions](https://dlmf.nist.gov/8)
- [Wichura's AS241 inverse normal](https://doi.org/10.2307/2347330)
- [Hörmann's Poisson rejection algorithm](<https://doi.org/10.1016/0167-6687(93)90997-4>)
- [Hörmann's binomial rejection algorithm](https://doi.org/10.57938/79ec156b-9c3d-4b5d-a939-07a1846443fd)
- [Stadlober's ratio of uniforms method](<https://doi.org/10.1016/0377-0427(90)90133-W>)
- [Marsaglia and Tsang's gamma sampler](https://doi.org/10.1145/358407.358414)

## License

[MIT](../LICENSE).

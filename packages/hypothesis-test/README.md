# `knotkit/hypothesis-test`

Calculate p-values for category counts, continuous samples, and 2×2 tables. Each result records its statistic and the
method used to evaluate the null distribution. The caller chooses a significance level and compares it with `pValue`.

## Install

```bash
npm install knotkit
```

`knotkit/hypothesis-test` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { Probability, binomialTest, chiSquaredGoodnessOfFitTest } from 'knotkit/hypothesis-test'

const fairCoin = binomialTest(63, 100)
const ratio = binomialTest(682, 925, { successProbability: Probability.make(0.75) })
const fit = chiSquaredGoodnessOfFitTest([23, 21, 30, 26], [0.25, 0.25, 0.25, 0.25].map(Probability.make))
```

`Probability` is the constructor from `knotkit/distribution`, re-exported for use with test options and p-values.

### Demo

See which gap between the observed and reference curves determines the one-sample test statistic.

Run from a repository checkout.

```sh
bun run demo:hypothesis-test
```

![The empirical CDF for eight observations rises faster than the uniform CDF, with its largest gap at 0.48.](./figures/cdf-gap.png)

A one-sample Kolmogorov–Smirnov test compares continuous observations to a fully specified reference distribution. For
these eight fixed observations, the largest CDF gap against Uniform(0, 1) is 0.52. Use the two-sample test for two
observed samples, and the count-based tests below for category counts or contingency tables.

## API

| Test                                                             | Input                                                                                   | Statistic                                                       |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `chiSquaredGoodnessOfFitTest(observed, probabilities, options?)` | Nonnegative category counts and null probabilities in the same order                    | Pearson's chi-squared statistic                                 |
| `kolmogorovSmirnovTest(sample, distribution, options?)`          | A finite sample and a continuous distribution                                           | The greatest CDF difference in the selected direction           |
| `twoSampleKolmogorovSmirnovTest(first, second, options?)`        | Two finite unpaired samples                                                             | The greatest empirical CDF difference in the selected direction |
| `binomialTest(successes, trials, options?)`                      | A success count and fixed trial count, with null `successProbability` defaulting to 0.5 | The observed number of successes                                |
| `fisherExactTest(table, options?)`                               | A 2×2 table of nonnegative counts                                                       | The top-left count under fixed margins                          |

Each test returns `statistic`, a branded `pValue`, and `method` set to `exact` or `asymptotic`. The chi-squared test
uses the upper tail and adds `degreesOfFreedom` and `smallestExpectedCount`. It accepts a count of fitted parameters via
`estimatedParameterCount`, defaulting to zero. Set `minimumExpectedCount` to pool adjacent categories from the tails
inward before computing the degrees of freedom.

The other tests accept and report an `alternative` of `two-sided`, `less`, or `greater`. The default is `two-sided`. For
count tests, `less` and `greater` correspond to lower and upper counts. For Kolmogorov–Smirnov, `greater` uses the
largest first CDF minus second CDF difference. `less` reverses that subtraction. In the one-sample case the empirical
CDF is the first CDF.

## Terms

- **Null hypothesis**: the distribution the data are assumed to follow. Each p-value is computed under it.
- **Alternative**: the departure from the null that counts as extreme. `two-sided` counts departures in either
  direction. For `binomialTest` and `fisherExactTest`, `less` and `greater` count lower and higher successes or top-left
  counts. For both Kolmogorov–Smirnov tests, `greater` measures how far the first CDF rises above the second (the
  empirical CDF above the supplied CDF in the one-sample test), and `less` measures the reverse.
- **Statistic**: the number each test computes from the data to rank outcomes, reported as `statistic`.
- **P-value**: the probability under the null of a statistic at least as extreme as the observed one, in the direction
  of the alternative.
- **Exact and asymptotic methods**: an `exact` p-value comes from the finite-sample null distribution. An `asymptotic`
  p-value comes from its large-sample limit and is reported where the exact calculation is unavailable or too costly.
- **Pooling**: merging adjacent chi-squared categories until each expected count reaches the `minimumExpectedCount`
  option. Zero, the default, disables pooling.
- **`smallestExpectedCount`**: the smallest expected count among the chi-squared categories that remain after dropping
  empty categories and pooling.
- **Mass allowance**: in the exact count tests, an outcome whose probability exceeds the observed outcome's probability
  by a relative factor of at most 1e-7 counts as equally likely, as R does. This keeps rounding from splitting outcomes
  that are equally likely in exact arithmetic.
- **Repeated sample values (ties)**: equal values within a Kolmogorov–Smirnov sample, or shared between the two samples.
  The exact null distributions assume a continuous distribution, under which repeated values have probability zero, so a
  sample with repeated values uses the asymptotic method.

## Errors

Invalid test inputs throw `HypothesisTestInvalidInputError`, whose `moduleName` is `'knotkit/hypothesis-test'`. Inspect
`HYPOTHESIS_TEST_ERROR_CODES` for its closed list. The codes identify empty or non-finite samples, invalid counts and
tables, invalid or mismatched category probabilities, insufficient categories or degrees of freedom, and invalid
options. Distribution parameter bounds surface as `DistributionInvalidInputError` with `INVALID_PARAMETER`.

## Performance

Run `bun --bun run --filter knotkit bench hypothesis-test/` for representative exact and asymptotic tests.
[Benchmark cases](./__tests__/bench/hypothesis-test.bench.ts)

## How it works

The goodness-of-fit test scales category probabilities by the observed total, with a total-probability allowance of
1e-12. Categories with zero observations and zero expected counts are dropped. A positive count when the expected count
is zero yields an infinite statistic and p-value zero. The remaining statistic is evaluated with the chi-squared
survival function.

The one-sample Kolmogorov–Smirnov test uses the finite-sample distribution when the sample has fewer than 100 values and
no repeated values. Its one-sided tail uses the Birnbaum–Tingey sum. The two-sided calculation uses the
Marsaglia–Tsang–Wang matrix method and the two disjoint one-sided tails at statistic 0.5 and above. The two-sample test
uses an exact lattice calculation when the sample-size product is below 10,000 and the pooled sample has no repeated
values. Otherwise both tests use their asymptotic distributions. These method switches follow the package's documented
bounds; SciPy chooses its own default switches and asymptotic approximations.

The exact count tests define a two-sided result by summing outcomes no more probable than the observation. The
comparison applies the mass allowance, matching R's convention. The Fisher statistic is the observed count. SciPy's 2×2
result reports a sample odds ratio. A zero-trial binomial test or zero-margin Fisher test has p-value one.
[Numerical reference provenance](./__tests__/fixtures/PROVENANCE.md)

## References

- [R binomial test](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/binom.test.html)
- [R Fisher test](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/fisher.test.html)
- [R Kolmogorov–Smirnov tests](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/ks.test.html)
- [Birnbaum and Tingey, one-sided confidence contours](https://doi.org/10.1214/aoms/1177729550)
- [Marsaglia, Tsang, and Wang, Evaluating Kolmogorov's Distribution](https://doi.org/10.18637/jss.v008.i18)

## License

[MIT](../LICENSE).

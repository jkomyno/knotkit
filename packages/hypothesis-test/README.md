# `knotkit/hypothesis-test`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/hypothesis-test/)

Calculate t-test, ANOVA, rank-test, goodness-of-fit, and exact-test p-values for category counts, continuous samples,
and 2×2 tables. Each result records its statistic and the method used to evaluate the null distribution. The caller
chooses a significance level and compares it with `pValue`.

## Install

```bash
npm install knotkit
```

`knotkit/hypothesis-test` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import {
  Probability,
  binomialTest,
  chiSquaredGoodnessOfFitTest,
  kruskalWallisTest,
  mannWhitneyUTest,
  oneWayAnova,
  welchTTest,
} from 'knotkit/hypothesis-test'

const fairCoin = binomialTest(63, 100)
const ratio = binomialTest(682, 925, {
  successProbability: Probability.make(0.75),
})
const fit = chiSquaredGoodnessOfFitTest([23, 21, 30, 26], [0.25, 0.25, 0.25, 0.25].map(Probability.make))
const means = welchTTest([2.1, 3.4, 1.9, 5.6], [1.2, 2.9, 3.1, 0.8, 2.2], {
  alternative: 'greater',
})
const groups = oneWayAnova([
  [6, 8, 4, 5],
  [8, 12, 9, 11],
  [13, 9, 11, 8],
])
const ranks = mannWhitneyUTest([19, 22, 16, 29, 24], [20, 11, 17, 12])
const medians = kruskalWallisTest([
  [2.9, 3.0, 2.5, 2.6],
  [3.8, 2.7, 4.0, 2.4],
  [2.8, 3.4, 3.7, 2.2],
])
```

`Probability` is the constructor from `knotkit/distribution`, re-exported for use with test options and p-values.

### Demo

See which gap between the observed and reference curves determines the one-sample test statistic, and how its size
decides the verdict.

Run from a repository checkout.

```sh
bun run demo:hypothesis-test
```

![Two panels. Eight observations clustered below 0.5 give an empirical CDF far above the uniform diagonal, with a largest gap of 0.52 and p = 0.015. Eight spread observations track the diagonal, with a largest gap of 0.08 and p above 0.99.](./figures/cdf-gap.png)

A one-sample Kolmogorov–Smirnov test compares continuous observations to a fully specified reference distribution. For
eight fixed observations clustered below 0.5, the largest CDF gap against Uniform(0, 1) is 0.52 (p = 0.015). Eight
observations spread across the interval leave a gap of only 0.08. Use the two-sample test for two observed samples, and
the count-based tests below for category counts or contingency tables.

## API

| Test                                                             | Input                                                                                   | Statistic                                                       |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `chiSquaredGoodnessOfFitTest(observed, probabilities, options?)` | Nonnegative category counts and null probabilities in the same order                    | Pearson's chi-squared statistic                                 |
| `kolmogorovSmirnovTest(sample, distribution, options?)`          | A finite sample and a continuous distribution                                           | The greatest CDF difference in the selected direction           |
| `twoSampleKolmogorovSmirnovTest(first, second, options?)`        | Two finite unpaired samples                                                             | The greatest empirical CDF difference in the selected direction |
| `oneSampleTTest(sample, expectedMean, options?)`                 | A sample of at least two values and the mean it is tested against                       | Student's t, as `scipy.stats.ttest_1samp`                       |
| `twoSampleTTest(first, second, options?)`                        | Two independent samples, assumed to share a variance                                    | Pooled-variance t, as `ttest_ind(equal_var=True)`               |
| `welchTTest(first, second, options?)`                            | Two independent samples of at least two values each                                     | Welch's t, as `ttest_ind(equal_var=False)`                      |
| `pairedTTest(first, second, options?)`                           | Two equal-length samples of paired measurements                                         | t of the differences, as `ttest_rel`                            |
| `oneWayAnova(groups)`                                            | At least two independent groups of finite values                                        | The F ratio, as `scipy.stats.f_oneway`                          |
| `mannWhitneyUTest(first, second, options?)`                      | Two independent samples                                                                 | U of `first`, as `scipy.stats.mannwhitneyu`                     |
| `wilcoxonSignedRankTest(differences, options?)`                  | Paired differences, or values minus a hypothesized median                               | Rank sum of positive differences, as `scipy.stats.wilcoxon`     |
| `kruskalWallisTest(groups)`                                      | At least two independent groups of finite values                                        | Tie-corrected H, as `scipy.stats.kruskal`                       |
| `binomialTest(successes, trials, options?)`                      | A success count and fixed trial count, with null `successProbability` defaulting to 0.5 | The observed number of successes                                |
| `fisherExactTest(table, options?)`                               | A 2×2 table of nonnegative counts                                                       | The top-left count under fixed margins                          |

Each test returns `statistic`, a branded `pValue`, and `method` set to `exact` or `asymptotic`. The chi-squared test
uses the upper tail and adds `degreesOfFreedom` and `smallestExpectedCount`. It accepts a count of fitted parameters via
`estimatedParameterCount`, defaulting to zero. Set `minimumExpectedCount` to pool adjacent categories from the tails
inward before computing the degrees of freedom.

The t-tests report `degreesOfFreedom`, which is fractional for `welchTTest`, and `method: 'exact'`. `oneWayAnova`
reports `numeratorDegreesOfFreedom` and `denominatorDegreesOfFreedom`. Its p-value is the upper F tail, so it takes no
`alternative`. For the t-tests, `greater` tests a (first) mean above the expected or second mean, and `less` the
reverse.

**Rank tests.** `mannWhitneyUTest` and `wilcoxonSignedRankTest` take `method` (`auto`, `exact`, or `asymptotic`) and
`continuityCorrection`, which only the normal approximation uses; it defaults to `true` for Mann–Whitney and `false` for
Wilcoxon, as in SciPy. `mannWhitneyUTest` also reports `secondStatistic`, the U of `second`, and
`wilcoxonSignedRankTest` reports `nonzeroCount`. `kruskalWallisTest` reports `degreesOfFreedom`, uses the upper
chi-squared tail with `method: 'asymptotic'`, and takes no `alternative`. For paired samples pass
`first.map((x, i) => x - second[i])` to `wilcoxonSignedRankTest`.

- `auto` Mann–Whitney is `exact` when there are no repeated values and the smaller sample has at most 8 values, which is
  SciPy's rule, and `asymptotic` otherwise. The exact distribution costs `O(m² n)` time for sample sizes `m <= n`;
  beyond `m² n = 2e7` `auto` falls back to `asymptotic` and an explicit `exact` throws `INVALID_OPTION`.
- `auto` Wilcoxon is `exact` when no difference is zero or tied in absolute value and there are at most 50 differences,
  else `asymptotic`. SciPy runs a permutation test for zeros or ties at 13 differences or fewer; this package uses the
  normal approximation. Zero differences are dropped (`zero_method='wilcox'`), and an explicit `exact` accepts up to 500
  nonzero differences.
- With repeated values an explicit `exact` follows SciPy: the null distribution assumes no ties, and the statistic is
  rounded conservatively.

**Zero variance.** SciPy returns NaN, or an infinite statistic, when a t-test or ANOVA denominator is zero. These
functions throw `ZERO_VARIANCE` instead: a constant sample, two constant samples, constant paired differences, or
constant groups. The rank tests throw it where every observation is equal, and `wilcoxonSignedRankTest` where every
difference is zero. `welchTTest` still accepts one constant sample beside a varying one. Samples too small for a
variance throw `TOO_SMALL_SAMPLE`, and fewer than two groups throw `TOO_FEW_GROUPS`. Degrees of freedom above 100,000
surface `DistributionInvalidInputError`.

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
tables, groups, zero variance, too many exact-test values, invalid or mismatched category probabilities, insufficient
categories or degrees of freedom, and invalid options. Distribution parameter bounds surface as
`DistributionInvalidInputError` with `INVALID_PARAMETER`.

## Performance

Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/hypothesis-test`
for representative exact and asymptotic tests. [Benchmark cases](./__tests__/bench/hypothesis-test.bench.ts)

## How it works

The t-tests take means and variances from `sampleMean` and `sampleVariance` in `knotkit/distribution`, which use
Welford's running updates, and evaluate the tail with `studentTDistribution`. Welch's degrees of freedom are
`(s₁²/m + s₂²/n)² / ((s₁²/m)²/(m − 1) + (s₂²/n)²/(n − 1))`. `pairedTTest` is `oneSampleTTest` of the differences.
`oneWayAnova` forms the between-group and within-group sums of squares around a running grand mean and evaluates the
upper tail of `fDistribution`. All p-values match SciPy to a relative 1e-9 in the fixtures.

The rank tests average the ranks of tied values. `mannWhitneyUTest` builds the exact null distribution of U from the
Gaussian binomial coefficient `∏ (1 − q^(n+k)) / (1 − q^k)` in BigInt, so counts never round, and uses the tie-corrected
normal approximation otherwise. `wilcoxonSignedRankTest` builds the signed-rank distribution by dynamic programming over
the ranks `1..n` with probability one half each. `kruskalWallisTest` divides H by `1 − Σ(t³ − t) / (N³ − N)` and
evaluates `chiSquaredDistribution`. Rank tests depend only on order, so a strictly increasing transform of the data (an
odd one for Wilcoxon) leaves their results unchanged.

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

- [SciPy `mannwhitneyu`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.mannwhitneyu.html),
  [`wilcoxon`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.wilcoxon.html), and
  [`kruskal`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.kruskal.html)
- [SciPy t-tests and f_oneway](https://docs.scipy.org/doc/scipy-1.15.3/reference/stats.html#hypothesis-tests-and-related-functions)
- [R binomial test](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/binom.test.html)
- [R Fisher test](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/fisher.test.html)
- [R Kolmogorov–Smirnov tests](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/ks.test.html)
- [Birnbaum and Tingey, one-sided confidence contours](https://doi.org/10.1214/aoms/1177729550)
- [Marsaglia, Tsang, and Wang, Evaluating Kolmogorov's Distribution](https://doi.org/10.18637/jss.v008.i18)

## License

[MIT](../LICENSE).

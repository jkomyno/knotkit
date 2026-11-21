# Hypothesis-test reference values

Regenerate from the repository root after installing the JavaScript dependencies.

```sh
uv run packages/hypothesis-test/__tests__/fixtures/generate-reference-values.py
```

The pinned generator was run with CPython 3.12.13, uv 0.13.8, mpmath 1.3.0, SciPy 1.15.3, NumPy 2.2.6, and the
repository's oxfmt 0.79.0. Its inline metadata pins the Python dependencies and their resolution date. CI and runtime
consumers only need the checked-in JSON.

- Binomial and Fisher references sum exact integer weights with a common denominator. A numeric input probability is
  interpreted as the exact binary64 value received by JavaScript. Both one-sided alternatives include the observed
  outcome. For two-sided tests, an outcome is included when its weight is at most the observed weight times
  `10000001 / 10000000`. The fixtures include the R Mendel and tea-tasting examples and near ties on both sides of this
  cutoff. Ordinary cases are cross-checked with SciPy, whose Fisher test uses a narrower tie allowance.
  [R exact binomial test](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/binom.test.html) ·
  [R Fisher test](https://stat.ethz.ch/R-manual/R-devel/library/stats/html/fisher.test.html)
- Chi-squared references form expected counts directly from the input probabilities and the observed total. The fixture
  defines each pooling group independently and evaluates the upper incomplete gamma function at 50 decimal digits.
  SciPy's chi-squared survival function cross-checks the results.
  [DLMF incomplete gamma functions](https://dlmf.nist.gov/8.2)
- Exact Kolmogorov–Smirnov rows use SciPy's `kstwo` and `ksone` survival functions for one sample, and
  `ks_2samp(method="exact")` for two samples. The alternative names follow the sign of the empirical CDF difference. The
  asymptotic rows evaluate the complementary Kolmogorov series at 50 decimal digits, switching to the theta
  transformation for small arguments. The one-sided asymptotic tail is `exp(-2z²)`. The argument `z` is the statistic
  times the square root of `n` for one sample or `mn / (m + n)` for two samples.
  [SciPy two-sample Kolmogorov–Smirnov test](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.ks_2samp.html)

Reference results are decimal strings. The exact rationals and high-precision calculations are written with up to 32
significant digits. SciPy references preserve the supplied binary64 result. In the public one-sample fixtures the
reference distribution is uniform on [0, 1].

- Parametric references call SciPy directly: `ttest_1samp`, `ttest_ind` with `equal_var=True` and `False`, `ttest_rel`,
  and `f_oneway`, for all three alternatives of the t-tests. SciPy's statistic, degrees of freedom, and p-value are
  stored as the binary64 value it returned. Rows where SciPy returns NaN for zero variance are omitted, because the
  library throws `ZERO_VARIANCE` there. Large-offset rows (values near 1e6) exercise numerical stability.
  [SciPy `ttest_ind`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.ttest_ind.html) ·
  [SciPy `f_oneway`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.f_oneway.html)

- Rank-test references call SciPy directly: `mannwhitneyu` (`exact` and `asymptotic`, with and without continuity
  correction), `wilcoxon` with `zero_method='wilcox'` (`exact` and `asymptotic`, with and without correction, including
  zero and tied differences), and `kruskal`, for tie-free and tied samples. Every row names its method explicitly, so
  the `auto` rule is tested separately. SciPy's statistic and p-value are stored as the binary64 value it returned.
  [SciPy `mannwhitneyu`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.mannwhitneyu.html) ·
  [SciPy `wilcoxon`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.wilcoxon.html) ·
  [SciPy `kruskal`](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.stats.kruskal.html)

# Distribution reference values

Regenerate from the repository root after installing the JavaScript dependencies.

```sh
uv run packages/distribution/__tests__/fixtures/generate-reference-values.py
```

The generator was run with CPython 3.12.13, uv 0.13.8, mpmath 1.3.0, SciPy 1.15.3, NumPy 2.2.6, and the repository's
oxfmt 0.79.0. Its inline metadata pins the Python dependency versions and a resolution date. The generator formats its
JSON with the locally installed oxfmt. Tests and CI read the checked-in JSON without a Python dependency.

## Reference calculations

- mpmath uses 50 decimal digits for the defining densities, masses, and tail integrals. The inverse normal temporarily
  uses 340 digits to resolve a probability of `1e-300` in the inverse error function.
- The generator evaluates tiny tails directly. It uses transformed quadrature of the defining beta density when both
  shapes exceed 1,000 because the hypergeometric representation converges slowly in that region.
- Python integers give exact hypergeometric outcome counts and cumulative sums. The table law sums binary-exact
  probabilities on each side of its evaluation points.
- SciPy supplies starting estimates for Poisson and binomial quantiles and continuous gamma and beta quantiles.
  High-precision arithmetic verifies the neighboring cumulative cutoffs for integer quantiles and solves the smaller
  tail equation for continuous quantiles. SciPy also cross-checks ordinary evaluations for each named law.
- Input numbers are interpreted as the exact binary64 values JavaScript receives. Results are stored as decimal strings
  with up to 32 significant digits, with decimal integers kept exact.

The `kernel` rows list arguments followed by the reference result, with lower and upper probabilities last for the two
incomplete functions. Each `families` row identifies either an evaluation at `x` or a quantile at `probability`. Runtime
cutoff tests use the distribution's computed cumulative probabilities to exercise rounding and plateaus. The custom
distribution tests construct callbacks from named laws and reuse those laws as references.

## Parameter conventions

Knotkit's geometric law counts failures before the first success, so SciPy's `geom` uses `loc=-1`. Gamma and exponential
use rate, the reciprocal of SciPy's scale. Log-normal uses the mean and standard deviation of the logarithm, so SciPy's
`s` is `logStandardDeviation` and `scale` is `exp(logMean)`. Hypergeometric passes population size, success count, and
sample size as SciPy's `M`, `n`, and `N` respectively. Uniform passes lower bound as location and the support width as
scale. [mpmath special functions](https://mpmath.org/doc/1.3.0/functions/expintegrals.html) ·
[SciPy statistical distributions](https://docs.scipy.org/doc/scipy-1.15.3/reference/stats.html)

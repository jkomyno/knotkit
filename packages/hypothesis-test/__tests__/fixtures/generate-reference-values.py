# /// script
# requires-python = "==3.12.*"
# dependencies = ["mpmath==1.3.0", "numpy==2.2.6", "scipy==1.15.3"]
# [tool.uv]
# exclude-newer = "2026-11-19T00:00:00Z"
# ///
"""Generate independent p-value references for the public hypothesis tests."""

from fractions import Fraction
from math import comb, factorial, isclose, isnan
from pathlib import Path
import json
import subprocess

from mpmath import mp
from scipy import stats

mp.dps = 50

ALTERNATIVES = ("two-sided", "less", "greater")
TIE_ALLOWANCE = Fraction(10_000_001, 10_000_000)


def decimal(value):
    if isinstance(value, Fraction):
        value = mp.mpf(value.numerator) / value.denominator
    return mp.nstr(value, 32, strip_zeros=False).replace("+inf", "Infinity")


def exact_p(weights, observed, alternative):
    if alternative == "less":
        selected = sum(weights[:observed + 1])
    elif alternative == "greater":
        selected = sum(weights[observed:])
    else:
        numerator = weights[observed] * TIE_ALLOWANCE.numerator
        denominator = TIE_ALLOWANCE.denominator
        selected = sum(weight for weight in weights if weight * denominator <= numerator)
    return Fraction(selected, sum(weights))


def binomial_references():
    examples = [
        (682, 925, 0.75),
        (2, 11, 0.3),
        (18, 20, 0.7),
        (0, 200, 0.5),
        (1, 100, 1e-8),
        (9, 10, 1 - 1e-12),
        (0, 1, 0.50000002),
        (0, 1, 0.50000003),
        (0, 0, 0.5),
        (0, 10, 0),
        (1, 10, 0),
        (10, 10, 1),
        (9, 10, 1),
    ]
    rows = []
    for successes, trials, probability in examples:
        success, denominator = Fraction(probability).as_integer_ratio()
        failure = denominator - success
        weights = [
            comb(trials, k) * success**k * failure**(trials - k)
            for k in range(trials + 1)
        ]
        for alternative in ALTERNATIVES:
            reference = exact_p(weights, successes, alternative)
            if trials > 0 and 0 < probability < 1:
                scipy_value = stats.binomtest(successes, trials, probability, alternative).pvalue
                assert isclose(scipy_value, float(reference), rel_tol=1e-9), (successes, probability, alternative)
            rows.append({
                "successes": successes,
                "trials": trials,
                "probability": probability,
                "alternative": alternative,
                "pValue": decimal(reference),
            })
    return rows


def hypergeometric_weights(population, successes, sample):
    lower = max(0, sample - (population - successes))
    upper = min(sample, successes)
    weights = [comb(successes, lower) * comb(population - successes, sample - lower)]
    for k in range(lower, upper):
        numerator = weights[-1] * (successes - k) * (sample - k)
        denominator = (k + 1) * (population - successes - sample + k + 1)
        weight, remainder = divmod(numerator, denominator)
        assert remainder == 0
        weights.append(weight)
    assert sum(weights) == comb(population, sample)
    return lower, weights


def fisher_references():
    examples = [
        ((3, 1), (1, 3)),
        ((6, 2), (1, 4)),
        ((0, 9), (11, 1)),
        ((0, 100), (100, 0)),
        ((5, 10), (10, 5)),
        # Adjacent mass ratio is 1 + 1 / (k² - 1), on either side of the tie allowance.
        ((4000, 4000), (4000, 3998)),
        ((3000, 3000), (3000, 2998)),
        ((0, 0), (4, 2)),
        ((4, 0), (2, 0)),
        ((0, 0), (0, 0)),
    ]
    rows = []
    for table in examples:
        (a, b), (c, d) = table
        lower, weights = hypergeometric_weights(a + b + c + d, a + c, a + b)
        for alternative in ALTERNATIVES:
            reference = exact_p(weights, a - lower, alternative)
            if a + b + c + d < 1000:
                scipy_value = stats.fisher_exact(table, alternative=alternative).pvalue
                assert isclose(scipy_value, float(reference), rel_tol=1e-9), (table, alternative)
            rows.append({"table": table, "alternative": alternative, "pValue": decimal(reference)})
    return rows


def cycle_probabilities(n):
    row = [1]
    for size in range(1, n + 1):
        row = [0] + [
            row[k - 1] + (size - 1) * (row[k] if k < size else 0)
            for k in range(1, size + 1)
        ]
    return [float(Fraction(count, factorial(n))) for count in row[1:]]


def chi_squared_references():
    cycle_counts = [100, 287, 330, 196, 73, 12, 2, 0, 0, 0]
    cycles = cycle_probabilities(10)
    # The final four cycle bins have a joint expectation below five at n=1000,
    # so the pooling includes the sixth bin and leaves the first five separate.
    examples = [
        ([20, 30, 50], [0.25, 0.25, 0.50], {}, ((0,), (1,), (2,))),
        ([245, 248, 251, 256], [0.25] * 4, {"estimatedParameterCount": 1}, ((0,), (1,), (2,), (3,))),
        ([1000, 0], [0.5, 0.5], {}, ((0,), (1,))),
        ([30, 2, 68], [0.25, 0, 0.75], {}, ((0,), (1,), (2,))),
        ([30, 0, 70], [0.25, 0, 0.75], {}, ((0,), (2,))),
        (cycle_counts, cycles, {}, tuple((i,) for i in range(len(cycles)))),
        (cycle_counts, cycles, {"minimumExpectedCount": 5}, ((0,), (1,), (2,), (3,), (4,), (5, 6, 7, 8, 9))),
        ([1, 9, 80, 9, 1], [0.01, 0.09, 0.8, 0.09, 0.01],
         {"minimumExpectedCount": 5}, ((0, 1), (2,), (3, 4))),
    ]
    rows = []
    for observed, probabilities, options, groups in examples:
        totals = [sum(observed[index] for index in group) for group in groups]
        expected = [sum(Fraction(probabilities[index]) for index in group) * sum(observed) for group in groups]
        statistic = (
            mp.inf if any(count and mass == 0 for count, mass in zip(totals, expected))
            else sum((count - mass)**2 / mass for count, mass in zip(totals, expected) if mass)
        )
        degrees = len(groups) - 1 - options.get("estimatedParameterCount", 0)
        if statistic == mp.inf:
            probability = mp.zero
        else:
            x = mp.mpf(statistic.numerator) / statistic.denominator
            probability = mp.gammainc(mp.mpf(degrees) / 2, x / 2, mp.inf, regularized=True)
            assert isclose(float(probability), stats.chi2.sf(float(x), degrees), rel_tol=1e-12)
        rows.append({
            "observed": observed,
            "probabilities": probabilities,
            "options": options,
            "statistic": decimal(statistic),
            "degreesOfFreedom": degrees,
            "smallestExpectedCount": decimal(min(expected)),
            "pValue": decimal(probability),
        })
    return rows


def asymptotic_p(scale_squared, statistic, alternative):
    if statistic == 0:
        return mp.one
    square = mp.mpf(scale_squared) * statistic**2
    if alternative != "two-sided":
        return mp.exp(-2 * square)
    if square < 1:
        cdf = mp.sqrt(2 * mp.pi / square) * mp.nsum(
            lambda k: mp.exp(-mp.pi**2 * (2 * k - 1)**2 / (8 * square)), [1, mp.inf],
        )
        return 1 - cdf
    return 2 * mp.nsum(lambda k: (-1)**(k - 1) * mp.exp(-2 * square * k**2), [1, mp.inf])


def one_sample_exact_p(n, statistic, alternative):
    distribution = stats.kstwo if alternative == "two-sided" else stats.ksone
    return mp.mpf(float(distribution.sf(statistic, n)))


def one_sample_exact_references():
    return [
        {"n": n, "statistic": d, "alternative": alternative, "pValue": decimal(one_sample_exact_p(n, d, alternative))}
        for n, d in [
            (1, 0), (1, 0.2), (1, 0.5), (1, 0.9), (1, 1), (2, 0.25), (2, 0.4),
            (8, 0.063), (8, 0.2), (8, 0.5), (8, 0.89), (16, 0.125), (16, 0.425),
            (32, 0.125), (32, 0.249), (48, 0.36),
            (99, 0.027), (99, 0.079), (99, 0.175), (99, 0.24), (99, 0.28), (99, 0.49),
        ]
        for alternative in ALTERNATIVES
    ]


def one_sample_asymptotic_references():
    return [
        {"n": n, "statistic": d, "alternative": alternative,
         "pValue": decimal(asymptotic_p(n, mp.mpf(d), alternative))}
        for n, d in [
            (100, 0), (100, 0.014), (100, 0.045), (100, 0.08), (100, 0.099), (100, 0.1),
            (100, 0.101), (100, 0.2), (100, 0.5), (1000, 0.02), (10000, 0.04), (10000, 0.15),
        ]
        for alternative in ALTERNATIVES
    ]


def statistic_for(positive, negative, alternative):
    return positive if alternative == "greater" else negative if alternative == "less" else max(positive, negative)


def one_sample_references():
    rows = []
    exact = [0.8 * rank / 99 for rank in range(1, 100)]
    asymptotic = [0.8 * rank / 100 for rank in range(1, 101)]
    with_tie = exact.copy()
    with_tie[10] = with_tie[9]
    for sample in [[0.18, 0.42, 0.53, 0.91], [0.43, 0.63, 0.79], exact, asymptotic, with_tie]:
        n = len(sample)
        # Match the binary64 ECDF at the public boundary before passing its statistic to the oracle.
        positive = max(0, max((i + 1) / n - x for i, x in enumerate(sample)))
        negative = max(0, max(x - i / n for i, x in enumerate(sample)))
        use_exact = n < 100 and len(set(sample)) == n
        for alternative in ALTERNATIVES:
            statistic = statistic_for(positive, negative, alternative)
            p_value = (
                one_sample_exact_p(n, statistic, alternative) if use_exact
                else asymptotic_p(n, mp.mpf(statistic), alternative)
            )
            rows.append({
                "sample": sample,
                "alternative": alternative,
                "statistic": decimal(mp.mpf(statistic)),
                "method": "exact" if use_exact else "asymptotic",
                "pValue": decimal(p_value),
            })
    return rows


def two_sample_references():
    rows = []
    for first, second in [
        ([0, 1, 2], [3, 4, 5, 6]),
        ([0, 2, 3, 8], [1, 4, 5, 6, 7]),
        ([1, 4, 6, 8], [0, 2, 3, 5, 7, 10]),
        ([0], [1]),
        ([0, 0, 1], [0, 2, 2, 3]),
        ([0, 1], [0, 1]),
        (list(range(0, 180, 2)), list(range(1, 190, 2))),
        (list(range(0, 198, 2)), list(range(1, 202, 2))),
        (list(range(0, 200, 2)), list(range(17, 217, 2))),
    ]:
        m, n = len(first), len(second)
        pooled = first + second
        use_exact = m * n < 10000 and len(set(pooled)) == m + n
        differences = [
            Fraction(sum(x <= value for x in first), m) - Fraction(sum(y <= value for y in second), n)
            for value in set(pooled)
        ]
        for alternative in ALTERNATIVES:
            statistic = statistic_for(max(differences), -min(differences), alternative)
            if use_exact:
                result = stats.ks_2samp(first, second, alternative=alternative, method="exact")
                assert isclose(float(statistic), result.statistic, rel_tol=1e-12)
                p_value = mp.mpf(float(result.pvalue))
            else:
                d = mp.mpf(statistic.numerator) / statistic.denominator
                p_value = asymptotic_p(mp.mpf(m * n) / (m + n), d, alternative)
            rows.append({
                "first": first,
                "second": second,
                "alternative": alternative,
                "statistic": decimal(statistic),
                "method": "exact" if use_exact else "asymptotic",
                "pValue": decimal(p_value),
            })
    return rows


T_SAMPLES = [
    ([2.1, 3.4, 1.9, 5.6, 4.4, 3.8, 2.7], [1.2, 2.9, 3.1, 0.8, 2.2, 1.7, 2.5, 3.3, 1.4]),
    ([5.1, 4.9, 5.3, 5.0, 5.2], [7.8, 2.1, 9.4, 0.3, 6.6, 4.0, 8.8]),
    ([10.0, 12.5, 11.1], [10.2, 10.1, 10.3, 10.0, 10.4, 10.2, 10.1, 10.3, 10.0, 10.2]),
    ([1e6 + 0.1, 1e6 + 0.4, 1e6 + 0.2, 1e6 + 0.9], [1e6 + 0.5, 1e6 + 0.3, 1e6 + 0.8, 1e6 + 0.6, 1e6 + 0.7]),
    ([0.0, 1.0], [0.5, 1.5, 2.5]),
    ([-3.2, -1.1, -2.4, -0.5, -4.0, -2.2], [-2.9, -0.3, -1.8, 0.4, -3.3, -1.0]),
    ([1.0, 2.0, 3.0, 4.0, 5.0], [1.0, 2.0, 3.0, 4.0, 5.0]),
    ([12.1, 14.3, 11.8, 13.5, 15.0], [11.2, 13.9, 12.0, 12.4, 13.8]),
    ([0.3, 0.1, 0.9, 0.4, 0.8, 0.2, 0.7, 0.5], [0.6, 0.2, 1.1, 0.3, 1.0, 0.5, 0.8, 0.9]),
    ([100.0, 101.0, 99.0, 100.5, 100.2, 99.8], [100.4, 100.9, 99.2, 100.1, 99.7, 100.6]),
]
ONE_SAMPLE_MEANS = [0.0, 3.0, 2.5, 5.1]


def t_row(result, extra):
    return {
        **extra,
        "statistic": decimal(mp.mpf(float(result.statistic))),
        "degreesOfFreedom": decimal(mp.mpf(float(result.df))),
        "pValue": decimal(mp.mpf(float(result.pvalue))),
    }


def t_test_references():
    rows = {"oneSample": [], "twoSample": [], "welch": [], "paired": []}
    for alternative in ALTERNATIVES:
        for first, second in T_SAMPLES:
            for expected in ONE_SAMPLE_MEANS:
                result = stats.ttest_1samp(first, expected, alternative=alternative)
                rows["oneSample"].append(t_row(result, {
                    "sample": first, "expectedMean": expected, "alternative": alternative,
                }))
            pair = {"first": first, "second": second, "alternative": alternative}
            rows["twoSample"].append(t_row(
                stats.ttest_ind(first, second, equal_var=True, alternative=alternative), pair))
            rows["welch"].append(t_row(
                stats.ttest_ind(first, second, equal_var=False, alternative=alternative), pair))
            # Constant differences give SciPy a NaN; the library throws ZERO_VARIANCE instead.
            if len(first) == len(second):
                paired = stats.ttest_rel(first, second, alternative=alternative)
                if not isnan(float(paired.statistic)):
                    rows["paired"].append(t_row(paired, pair))
    return rows


ANOVA_GROUPS = [
    [[6.0, 8.0, 4.0, 5.0, 3.0, 4.0], [8.0, 12.0, 9.0, 11.0, 6.0, 8.0], [13.0, 9.0, 11.0, 8.0, 7.0, 12.0]],
    [[2.1, 3.4, 1.9], [5.6, 4.4, 3.8, 2.7, 3.0], [1.2, 2.9]],
    [[1.0, 2.0], [3.0, 4.0]],
    [[1.0], [2.0], [3.0, 5.0]],
    [[10.0, 10.1, 9.9, 10.2], [10.0, 10.2, 9.8, 10.1], [10.1, 9.9, 10.0, 10.2], [9.9, 10.0, 10.1, 10.0]],
    [[1e6 + 0.1, 1e6 + 0.4, 1e6 + 0.2], [1e6 + 0.5, 1e6 + 0.3, 1e6 + 0.8], [1e6 + 0.9, 1e6 + 1.4, 1e6 + 1.1]],
    [[0.0, 1.0, 2.0], [100.0, 101.0, 102.0, 103.0]],
]


def anova_references():
    rows = []
    for groups in ANOVA_GROUPS:
        result = stats.f_oneway(*groups)
        n = sum(len(group) for group in groups)
        rows.append({
            "groups": groups,
            "statistic": decimal(mp.mpf(float(result.statistic))),
            "numeratorDegreesOfFreedom": len(groups) - 1,
            "denominatorDegreesOfFreedom": n - len(groups),
            "pValue": decimal(mp.mpf(float(result.pvalue))),
        })
    return rows


MWU_SAMPLES = [
    ([1.1, 2.4, 3.7, 5.2, 6.8], [0.4, 2.9, 4.1, 7.5, 8.3, 9.6]),
    ([0.3, 0.9, 1.4], [2.2, 2.8, 3.1, 3.9, 4.4, 5.0, 5.8, 6.1, 7.7, 8.2]),
    ([4.5, 1.2, 8.8, 3.3, 7.1, 6.4, 2.6, 9.9, 5.5], [3.9, 0.7, 6.9, 2.1, 8.1, 4.8, 1.9, 7.7, 5.1]),
    ([5.0], [1.0, 2.0, 3.0, 4.0, 6.0, 7.0]),
    ([1, 2, 2, 3, 3, 3, 4], [2, 3, 4, 4, 5, 5, 6, 6]),
    ([0, 0, 1, 1, 1, 2], [1, 2, 2, 3, 3]),
    ([1.0, 2.0, 2.0], [2.0, 2.0, 3.0, 4.0]),
    ([float(x) + 0.37 * (x % 7) for x in range(0, 40)], [float(x) + 0.61 * (x % 5) + 3 for x in range(0, 35)]),
    ([float(x * 3 % 41) for x in range(30)], [float(x * 5 % 37) + 2 for x in range(25)]),
]


def mwu_references():
    rows = []
    for first, second in MWU_SAMPLES:
        configurations = [("exact", True), ("asymptotic", True), ("asymptotic", False)]
        # The exact null distribution is built by BigInt dynamic programming; keep it within the library's work limit.
        if min(len(first), len(second)) ** 2 * max(len(first), len(second)) > 2e7 or min(len(first), len(second)) > 20:
            configurations = configurations[1:]
        for alternative in ALTERNATIVES:
            for method, continuity in configurations:
                result = stats.mannwhitneyu(
                    first, second, use_continuity=continuity, alternative=alternative, method=method)
                rows.append({
                    "first": first,
                    "second": second,
                    "alternative": alternative,
                    "method": method,
                    "continuityCorrection": continuity,
                    "statistic": decimal(mp.mpf(float(result.statistic))),
                    "pValue": decimal(mp.mpf(float(result.pvalue))),
                })
    return rows


WILCOXON_DIFFERENCES = [
    [1.5, -0.7, 2.3, 3.1, -1.2, 0.4, 2.8, -0.2],
    [0.9, 2.1, -1.4, 3.3, 0.6, 1.8, -2.5, 4.2, 1.1, 2.7, -0.3, 3.9],
    [1.0, -2.0, 2.0, 3.0, -3.0, 3.0, 4.0, 1.0, -1.0, 5.0],
    [0.0, 1.5, -0.5, 0.0, 2.5, 3.5, -1.5, 4.5, 0.0, 0.8],
    [0.0, 1.0, -1.0, 2.0, 2.0, 0.0, -3.0, 3.0, 4.0, 5.0, -2.0],
    [2.5, 1.5, 3.5, -0.5, 4.5, 0.5, 5.5],
    [-1.1, -2.3, -0.4, -3.8, -0.9, -1.7],
    [float(((i * 7) % 23) - 9) + 0.01 * i for i in range(1, 61)],
    [float(((i * 5) % 11) - 4) for i in range(1, 41)],
]


def wilcoxon_references():
    rows = []
    for differences in WILCOXON_DIFFERENCES:
        nonzero = sum(1 for d in differences if d != 0)
        configurations = [("exact", False), ("asymptotic", False), ("asymptotic", True)]
        if nonzero > 500:
            configurations = configurations[1:]
        for alternative in ALTERNATIVES:
            for method, correction in configurations:
                result = stats.wilcoxon(
                    differences, zero_method="wilcox", correction=correction, alternative=alternative,
                    method=method)
                rows.append({
                    "differences": differences,
                    "alternative": alternative,
                    "method": method,
                    "continuityCorrection": correction,
                    "statistic": decimal(mp.mpf(float(result.statistic))),
                    "nonzeroCount": nonzero,
                    "pValue": decimal(mp.mpf(float(result.pvalue))),
                })
    return rows


KRUSKAL_GROUPS = [
    [[2.9, 3.0, 2.5, 2.6, 3.2], [3.8, 2.7, 4.0, 2.4], [2.8, 3.4, 3.7, 2.2, 2.0]],
    [[1.1, 4.2, 3.3, 5.9], [2.6, 7.1, 6.4]],
    [[6.4, 6.8, 7.2, 8.3, 8.4, 9.1, 9.4, 9.7], [2.5, 3.7, 4.9, 5.4, 5.9, 6.0, 7.5, 7.8], [1.3, 4.1, 4.6, 5.2, 8.0, 9.2]],
    [[1, 2, 2, 3], [2, 3, 3, 4, 4], [4, 5, 5, 5, 6, 6]],
    [[1, 1, 2], [1, 2, 2, 3]],
    [[0.5, 1.5, 2.5, 3.5], [1.0, 2.0, 3.0], [4.0, 5.0, 6.0, 7.0, 8.0], [2.2, 4.4, 6.6]],
    [[1, 1, 1, 2, 2], [1, 2, 2, 3, 3, 3], [2, 3, 3, 4], [3, 4, 4, 4, 5, 5]],
    [[5.0], [1.0], [3.0, 9.0]],
]


def kruskal_references():
    rows = []
    for groups in KRUSKAL_GROUPS:
        result = stats.kruskal(*groups)
        rows.append({
            "groups": groups,
            "statistic": decimal(mp.mpf(float(result.statistic))),
            "degreesOfFreedom": len(groups) - 1,
            "pValue": decimal(mp.mpf(float(result.pvalue))),
        })
    return rows


def main():
    references = {
        "chiSquared": chi_squared_references(),
        "binomial": binomial_references(),
        "fisher": fisher_references(),
        "oneSampleExact": one_sample_exact_references(),
        "oneSampleAsymptotic": one_sample_asymptotic_references(),
        "oneSample": one_sample_references(),
        "twoSample": two_sample_references(),
        "tTest": t_test_references(),
        "anova": anova_references(),
        "mannWhitney": mwu_references(),
        "wilcoxon": wilcoxon_references(),
        "kruskal": kruskal_references(),
    }
    target = Path(__file__).with_name("reference-values.json")
    repository = target.resolve().parents[4]
    formatted = subprocess.run(
        [str(repository / "node_modules/.bin/oxfmt"), "--stdin-filepath", str(target)],
        input=json.dumps(references),
        text=True,
        cwd=repository,
        check=True,
        stdout=subprocess.PIPE,
    )
    target.write_text(formatted.stdout, encoding="utf-8")


if __name__ == "__main__":
    main()

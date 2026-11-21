# /// script
# requires-python = "==3.12.*"
# dependencies = ["mpmath==1.3.0", "numpy==2.2.6", "scipy==1.15.3"]
# [tool.uv]
# exclude-newer = "2026-11-19T00:00:00Z"
# ///
"""Generate independent distribution and special-function reference values."""

from bisect import bisect_left
from functools import cache
from math import comb, isclose
from pathlib import Path
import json
import subprocess

from mpmath import mp
from scipy import stats

mp.dps = 50


def decimal(value):
    return mp.nstr(value, 32, strip_zeros=False).replace("+inf", "Infinity").replace("-inf", "-Infinity")


def normal_tails(z):
    return mp.erfc(-z / mp.sqrt(2)) / 2, mp.erfc(z / mp.sqrt(2)) / 2


def normal_quantile(p):
    # Keep 2p-1 distinct from -1 when p is far below working epsilon.
    with mp.workdps(340):
        return mp.sqrt(2) * mp.erfinv(2 * p - 1)


def gamma_tails(a, x):
    # Integrate the smaller tail directly. Around small a the crossover can
    # move, but both tails are still resolved at 50 digits near x = a.
    if x < a:
        lower = mp.gammainc(a, 0, x, regularized=True)
        return lower, 1 - lower
    upper = mp.gammainc(a, x, mp.inf, regularized=True)
    return 1 - upper, upper


def beta_lower(a, b, x):
    # Hypergeometric continuation in mpmath's betainc can be too slow when both
    # shapes are large. Integrate its defining beta density on that part of the grid.
    if a > 1000 and b > 1000:
        mean = a / (a + b)
        deviation = mp.sqrt(mean * (1 - mean) / (a + b + 1))
        log_beta = mp.loggamma(a) + mp.loggamma(b) - mp.loggamma(a + b)
        log_density = (a - 1) * mp.log(x) + (b - 1) * mp.log1p(-x) - log_beta
        end = x / deviation

        def relative_density(distance):
            shift = distance * deviation
            if shift >= x:
                return mp.zero
            return mp.exp((a - 1) * mp.log1p(-shift / x) + (b - 1) * mp.log1p(shift / (1 - x)))

        splits = [distance for distance in (0, 1, 4, 10, 25, 50, 100) if distance < end]
        return mp.exp(log_density) * deviation * mp.quad(relative_density, [*splits, end])
    return mp.betainc(a, b, 0, x, regularized=True)


def beta_tails(a, b, x):
    # The small tail uses its own integral. Subtracting it from 1 is safe for the large tail.
    if x <= a / (a + b):
        lower = beta_lower(a, b, x)
        return lower, 1 - lower
    upper = beta_lower(b, a, 1 - x)
    return 1 - upper, upper


def log_poisson_mass(k, mean):
    return k * mp.log(mean) - mean - mp.loggamma(k + 1)


def log_binomial_mass(k, trials, probability):
    return (
        mp.loggamma(trials + 1)
        - mp.loggamma(k + 1)
        - mp.loggamma(trials - k + 1)
        + k * mp.log(probability)
        + (trials - k) * mp.log1p(-probability)
    )


@cache
def hypergeometric_counts(population, successes, sample):
    lower = max(0, sample - (population - successes))
    upper = min(successes, sample)
    counts = [
        comb(successes, k) * comb(population - successes, sample - k)
        for k in range(lower, upper + 1)
    ]
    normalizer = comb(population, sample)
    assert sum(counts) == normalizer
    return lower, counts, normalizer


def log_hypergeometric_mass(k, population, successes, sample):
    lower, counts, normalizer = hypergeometric_counts(population, successes, sample)
    return mp.log(mp.mpf(counts[k - lower]) / normalizer)


def normal_log_density(z):
    return -(z * z + mp.log(2 * mp.pi)) / 2


def gamma_log_density(a, rate, x):
    return a * mp.log(rate) + (a - 1) * mp.log(x) - rate * x - mp.loggamma(a)


def beta_log_density(a, b, x):
    return (a - 1) * mp.log(x) + (b - 1) * mp.log1p(-x) - mp.log(mp.beta(a, b))


def kernel_fixtures():
    gamma_points = [
        (0.001, 1e-300), (0.001, 0.2), (0.5, 1e-100), (0.5, 0.2),
        (0.5, 30), (1, 5), (2, 1e-100), (2, 698), (2.5, 0.4),
        (5.5, 3), (5.5, 17), (10, 8), (10, 10), (10, 12), (10, 105),
        (29, 20), (29.5, 31), (30, 31),
        (1000, 850), (1000, 999), (1000, 1000), (1000, 1001), (1000, 1170),
        (100000, 98000), (100000, 99999), (100000, 100000), (100000, 100001), (100000, 102000),
    ]
    beta_points = [
        (0.001, 0.001, 1e-300), (0.001, 0.001, 0.5), (0.001, 0.001, 0.99999999999),
        (0.001, 100000, 1e-7), (100000, 0.001, 0.9999999), (0.1, 3, 0.002),
        (0.5, 0.5, 0.75), (1, 7, 0.25), (5, 1, 0.8), (10, 2, 0.55),
        (2, 3, 1e-145), (4, 32, 0.999999999),
        (1000, 1000, 0.49), (1000, 1000, 0.5), (1000, 1000, 0.51),
        (100000, 3000, 0.97), (3000, 100000, 0.03),
        (100000, 100000, 0.495), (100000, 100000, 0.5), (100000, 100000, 0.505),
    ]

    def rows(arguments, evaluate):
        return [[*point, decimal(evaluate(*map(mp.mpf, point)))] for point in arguments]

    def tail_rows(arguments, evaluate):
        return [[*point, *map(decimal, evaluate(*map(mp.mpf, point)))] for point in arguments]

    return {
        "logGamma": rows(
            [(x,) for x in (0.001, 0.03, 0.2, 0.5, 0.9, 0.999999, 1, 1.000001,
                            1.25, 1.4616321449683622, 1.999999, 2, 2.000001, 3.5, 8, 30, 1000, 100000)],
            mp.loggamma,
        ),
        "errorFunction": rows(
            [(x,) for x in (-27, -6, -1.25, -0.25, 0, 0.25, 0.84375, 1.25, 2.857142857,
                            4, 8, 14, 24, 26, 26.2)],
            mp.erfc,
        ),
        "loader": {
            "stirlingError": rows(
                [(x,) for x in (0.001, 0.5, 1, 1.5, 9.25, 14.99, 15, 15.01, 35, 1000, 100000)],
                lambda x: mp.loggamma(x + 1) - (x + 0.5) * mp.log(x) + x - mp.log(2 * mp.pi) / 2,
            ),
            "deviancePart": rows(
                [(0, 1), (1, 1), (1, 0.001), (1, 100000), (5, 5.002),
                 (1000, 999.999), (99999, 100000), (100001, 100000)],
                lambda x, mean: x * mp.log(x / mean) + mean - x if x else mean,
            ),
            "logPoissonMass": rows(
                [(0, 1e-3), (5, 0.01), (9, 15), (130, 10), (900, 1000),
                 (100000, 100000), (98000, 100000), (111000, 100000)],
                log_poisson_mass,
            ),
            "logBinomialMass": rows(
                [(0, 10, 0.3), (10, 10, 0.3), (2, 10, 0.3), (2, 100000, 0.999e-5),
                 (10000, 100000, 0.12), (100000, 200000, 0.5), (91000, 200000, 0.5)],
                log_binomial_mass,
            ),
            "logHypergeometricMass": rows(
                [(0, 20, 9, 6), (6, 20, 9, 6), (2, 20, 9, 6), (40, 100000, 37000, 71),
                 (50, 100000, 50, 600), (0, 1, 0, 0)],
                lambda k, population, successes, sample: log_hypergeometric_mass(
                    *map(int, (k, population, successes, sample)),
                ),
            ),
        },
        "incompleteGamma": tail_rows(gamma_points, gamma_tails),
        "incompleteBeta": tail_rows(beta_points, beta_tails),
        "inverseNormal": rows(
            [(p,) for p in (1e-300, 1e-100, 1e-30, 1e-12, 1e-6, 0.02, 0.24, 0.5, 0.8, 0.99,
                            1 - 2**-40, 1 - 2**-53)],
            normal_quantile,
        ),
    }


def first_outcome(probability, estimate, lower, cumulative):
    # The double-precision estimate starts the search near the correct cutoff.
    # Accept an integer only after the high-precision CDF certifies both sides.
    while cumulative(estimate) < probability:
        estimate += 1
    while estimate > lower and cumulative(estimate - 1) >= probability:
        estimate -= 1
    return estimate


def inverse_tail(tails, probability, estimate, parameterize):
    # SciPy only supplies the starting point. Find and verify the root in mpmath
    # using whichever tail carries the smaller probability.
    index = 0 if probability <= 0.5 else 1
    target = mp.log(probability if index == 0 else 1 - probability)

    def error(point):
        return mp.log(tails(parameterize(point))[index]) - target

    result = mp.findroot(error, estimate, tol=mp.mpf("1e-84"))
    assert abs(error(result)) < mp.mpf("1e-38")
    return parameterize(result)


def family_fixtures(names, cases, evaluate, quantile):
    evaluation = []
    quantiles = []
    for inputs, locations, probabilities in cases:
        parameters = dict(zip(names, inputs, strict=True))
        exact_inputs = tuple(map(mp.mpf, inputs))
        for x in locations:
            log_value, lower, upper = evaluate(*exact_inputs, mp.mpf(x))
            evaluation.append({
                "parameters": parameters,
                "x": x,
                "value": decimal(mp.exp(log_value)),
                "logValue": decimal(log_value),
                "cumulativeProbability": decimal(lower),
                "survivalProbability": decimal(upper),
            })
        for p in probabilities:
            quantiles.append({
                "parameters": parameters,
                "probability": p,
                "value": decimal(quantile(*exact_inputs, mp.mpf(p))),
            })
    return {"evaluation": evaluation, "quantiles": quantiles}


def poisson_reference():
    def evaluate(mean, x):
        upper, lower = gamma_tails(x + 1, mean)
        return log_poisson_mass(x, mean), lower, upper

    return family_fixtures(
        ["mean"],
        [
            ((0.001,), (0, 1, 5, 20), (0.1, 0.9995)),
            ((3,), (0, 2, 3, 12, 25), (0.04, 0.5, 0.98, 1 - 2**-20)),
            ((10,), (0, 7, 10, 15, 151), (0.05, 0.49, 0.95)),
            ((100000,), (98000, 99999, 100000, 100001, 102000, 111000), (0.0001, 0.54, 0.9999)),
        ],
        evaluate,
        lambda mean, p: first_outcome(
            p, int(stats.poisson.ppf(float(p), float(mean))), 0, lambda k: gamma_tails(k + 1, mean)[1],
        ),
    )


def binomial_reference():
    def tails(trials, probability, k):
        if k == trials:
            return mp.one, mp.zero
        upper, lower = beta_tails(k + 1, trials - k, probability)
        return lower, upper

    def evaluate(trials, probability, x):
        return log_binomial_mass(x, trials, probability), *tails(trials, probability, x)

    return family_fixtures(
        ["trials", "successProbability"],
        [
            ((10, 0.3), (0, 1, 2, 3, 4, 8, 10), (1e-8, 0.33, 0.5, 0.8, 0.999)),
            ((25, 1e-12), (0, 1, 5, 20, 25), (0.5, 1 - 1e-10)),
            ((25, 1 - 1e-12), (0, 5, 24, 25), (1e-12, 0.5)),
            ((1000, 0.01), (0, 8, 9, 10, 21, 200), (0.01, 0.25, 0.95)),
            ((200000, 0.5), (99000, 99999, 100000, 100001, 101000, 109000), (0.001, 0.6, 0.9999)),
        ],
        evaluate,
        lambda trials, probability, p: first_outcome(
            p, int(stats.binom.ppf(float(p), int(trials), float(probability))), 0,
            lambda k: tails(trials, probability, k)[0],
        ),
    )


def geometric_reference():
    def evaluate(probability, x):
        log_failure = mp.log1p(-probability)
        return (
            mp.log(probability) + x * log_failure,
            -mp.expm1((x + 1) * log_failure),
            mp.exp((x + 1) * log_failure),
        )

    return family_fixtures(
        ["successProbability"],
        [
            ((0.25,), (0, 1, 9, 100, 1500), (0.23, 0.5, 0.99, 1 - 2**-20)),
            ((1e-8,), (0, 1, 10**7, 10**8, 10**9), (0.0001, 0.5, 0.999)),
            ((1 - 1e-12,), (0, 1, 5, 15, 25), (0.001, 0.5, 1 - 2**-36)),
        ],
        evaluate,
        lambda probability, p: int(mp.ceil(mp.log1p(-p) / mp.log1p(-probability))) - 1,
    )


def hypergeometric_reference():
    def evaluate(population, successes, sample, x):
        lower, counts, normalizer = hypergeometric_counts(*map(int, (population, successes, sample)))
        index = int(x) - lower
        return (
            mp.log(mp.mpf(counts[index]) / normalizer),
            mp.mpf(sum(counts[:index + 1])) / normalizer,
            mp.mpf(sum(counts[index + 1:])) / normalizer,
        )

    def quantile(population, successes, sample, p):
        lower, counts, normalizer = hypergeometric_counts(*map(int, (population, successes, sample)))
        cumulative = []
        total = 0
        for count in counts:
            total += count
            cumulative.append(mp.mpf(total) / normalizer)
        return lower + bisect_left(cumulative, p)

    return family_fixtures(
        ["populationSize", "successCount", "sampleSize"],
        [
            ((20, 9, 6), (0, 1, 2, 3, 4, 5, 6), (0.005, 0.5, 0.98)),
            ((100000, 37000, 71), (0, 12, 26, 40, 71), (0.001, 0.52, 0.98)),
            ((100000, 50, 600), (0, 1, 5, 10, 50), (0.05, 0.8, 0.99)),
            ((100000, 30, 99990), (20, 25, 28, 29, 30), (1e-8, 0.01, 0.99)),
        ],
        evaluate,
        quantile,
    )


def normal_reference():
    def evaluate(mean, deviation, x):
        z = (x - mean) / deviation
        return normal_log_density(z) - mp.log(deviation), *normal_tails(z)

    # The end points straddle the normal cutoff near a tail of 1e-300.
    return family_fixtures(
        ["mean", "standardDeviation"],
        [
            ((0, 1), (-37.0470962993612, -14, -2, 0, 0.5, 8, 14, 37.0470962993612),
             (1e-300, 1e-100, 0.01, 0.5, 0.8, 1 - 2**-53)),
            ((10, 0.25), (8, 9.9, 10, 10.2, 16), (0.1, 0.5, 0.9)),
            ((-10, 100), (-1000, -10, 100, 900), (0.001, 0.5, 0.999)),
            ((1000000, 1000000), (-1000000, 0, 1000000, 3000000), (0.00001, 0.5, 0.99)),
            ((-1000000, 1000000), (-3000000, -1000000, 0, 1000000), (0.01, 0.5, 0.99999)),
        ],
        evaluate,
        lambda mean, deviation, p: mean + deviation * normal_quantile(p),
    )


def log_normal_reference():
    def evaluate(mean, deviation, x):
        z = (mp.log(x) - mean) / deviation
        return normal_log_density(z) - mp.log(x * deviation), *normal_tails(z)

    return family_fixtures(
        ["logMean", "logStandardDeviation"],
        [
            ((0, 1), (1e-16, 0.01, 0.5, 1, 2, 100, 1e16), (1e-300, 0.001, 0.5, 1 - 2**-53)),
            ((-2, 0.25), (0.001, 0.1, 0.135, 0.19, 4), (1e-20, 0.17, 0.95)),
            ((3, 2), (1e-18, 1, 10, 22, 1000, 1e25), (0.01, 0.4, 0.8)),
            ((100, 10), (1e-30, 1e20, 1e43, 1e50, 1e90), (0.001, 0.5, 0.999)),
            ((-100, 10), (1e-90, 1e-50, 1e-43, 1e-20, 1e30), (0.001, 0.5, 0.999)),
        ],
        evaluate,
        lambda mean, deviation, p: mp.exp(mean + deviation * normal_quantile(p)),
    )


def gamma_quantile(a, rate, p):
    initial = stats.gamma.ppf(float(p), a=float(a), scale=1 / float(rate))
    return inverse_tail(lambda x: gamma_tails(a, rate * x), p, mp.log(initial), mp.exp)


def gamma_reference():
    return family_fixtures(
        ["shape", "rate"],
        [
            ((0.001, 2), (1e-300, 1e-20, 0.0001, 0.25, 1, 25), (0.5, 0.89, 0.99)),
            ((0.5, 1), (1e-200, 1e-10, 0.01, 0.2, 1, 35), (0.0001, 0.25, 0.77, 0.99)),
            ((1, 5), (1e-12, 0.1, 0.4, 1, 6, 140), (1e-20, 0.01, 0.5, 1 - 2**-53)),
            ((10, 3), (0.1, 1, 3, 4, 20, 101), (1e-25, 0.01, 0.5, 0.9, 0.99)),
            ((1000, 1), (850, 999, 1000, 1001, 1170), (1e-8, 0.22, 0.8)),
            ((100000, 2), (49000, 49999.5, 50000, 50000.5, 51000), (1e-8, 0.22, 0.8)),
            ((2, 100000), (2**-20, 2**-17, 2**-16, 2**-13), (0.001, 0.5, 0.999)),
        ],
        lambda a, rate, x: (gamma_log_density(a, rate, x), *gamma_tails(a, rate * x)),
        gamma_quantile,
    )


def exponential_reference():
    return family_fixtures(
        ["rate"],
        [
            ((0.01,), (0, 1e-100, 0.05, 1, 100, 1000, 68000), (1e-200, 0.02, 0.96, 1 - 2**-53)),
            ((4,), (0, 1e-12, 0.01, 0.5, 1, 20, 175), (1e-20, 0.45, 0.99)),
            ((100000,), (0, 1e-6, 1e-5, 0.01), (0.01, 0.5, 0.999)),
        ],
        lambda rate, x: (mp.log(rate) - rate * x, -mp.expm1(-rate * x), mp.exp(-rate * x)),
        lambda rate, p: -mp.log1p(-p) / rate,
    )


def chi_squared_reference():
    return family_fixtures(
        ["degreesOfFreedom"],
        [
            ((0.002,), (1e-300, 1e-6, 0.5, 2, 10), (0.5, 0.72, 0.99)),
            ((1,), (1e-100, 0.05, 1, 15, 100), (0.001, 0.25, 0.92)),
            ((7,), (1e-6, 0.5, 7, 15, 200), (0.001, 0.5, 0.999)),
            ((2000,), (1850, 2000, 2150), (0.1, 0.8)),
            ((200000,), (195000, 200000, 205000), (1e-8, 0.54, 0.999)),
        ],
        lambda dof, x: (gamma_log_density(dof / 2, mp.mpf("0.5"), x), *gamma_tails(dof / 2, x / 2)),
        lambda dof, p: gamma_quantile(dof / 2, mp.mpf("0.5"), p),
    )


def beta_reference():
    def quantile(a, b, p):
        estimate = stats.beta.ppf(float(p), float(a), float(b))
        log_odds = mp.log(mp.mpf(estimate) / (1 - mp.mpf(estimate)))
        return inverse_tail(
            lambda x: beta_tails(a, b, x), p, log_odds, lambda y: 1 / (1 + mp.exp(-y)),
        )

    return family_fixtures(
        ["alpha", "beta"],
        [
            ((0.001, 0.001), (1e-300, 1e-10, 0.25, 0.5, 0.91, 1 - 2**-40), (0.495, 0.5, 0.505)),
            ((0.5, 3), (1e-120, 0.01, 0.3, 0.5, 0.9, 0.999999), (1e-20, 0.02, 0.68, 0.99)),
            ((2, 3), (1e-145, 0.01, 0.35, 0.5, 0.9, 0.999999), (0.001, 0.57, 0.99)),
            ((1000, 1000), (0.49, 0.5, 0.51), (0.005, 0.7, 0.99)),
            ((100000, 3000), (0.969, 0.97, 0.971, 0.972), (0.1, 0.5, 0.9)),
            ((100000, 100000), (0.46, 0.495, 0.5, 0.505, 0.54), (1e-5, 0.5, 0.98)),
        ],
        lambda a, b, x: (beta_log_density(a, b, x), *beta_tails(a, b, x)),
        quantile,
    )


def student_t_tails(v, x):
    # The tail beyond |x| is half of an incomplete beta in v / (v + x^2).
    tail = beta_tails(v / 2, mp.mpf("0.5"), v / (v + x * x))[0] / 2
    return (tail, 1 - tail) if x < 0 else (1 - tail, tail)


def student_t_log_density(v, x):
    return (
        mp.loggamma((v + 1) / 2) - mp.loggamma(v / 2) - mp.log(v * mp.pi) / 2 - (v + 1) / 2 * mp.log1p(x * x / v)
    )


def student_t_reference():
    def quantile(v, p):
        estimate = stats.t.ppf(float(p), float(v))
        return inverse_tail(lambda x: student_t_tails(v, x), p, mp.mpf(estimate), lambda y: y)

    return family_fixtures(
        ["degreesOfFreedom"],
        [
            ((0.5,), (-1e6, -3, -0.01, 0, 0.7, 25, 1e5), (0.001, 0.3, 0.5, 0.9, 0.999)),
            ((1,), (-1e10, -2, 0, 0.25, 6, 1e8), (1e-8, 0.2, 0.5, 0.75, 0.99)),
            ((2,), (-50, -1, 0, 0.5, 4, 1e4), (1e-6, 0.3, 0.5, 0.95)),
            ((3.5,), (-100, -2, 0, 1e-8, 1.5, 12), (0.001, 0.25, 0.6, 0.99)),
            ((30,), (-40, -2.5, 0, 0.1, 1.7, 8), (1e-10, 0.3, 0.975)),
            ((1000,), (-10, -1, 0, 0.3, 2, 9), (0.01, 0.5, 0.995)),
            ((100000,), (-5, -1, 0, 0.5, 3), (0.01, 0.4, 0.999)),
        ],
        lambda v, x: (student_t_log_density(v, x), *student_t_tails(v, x)),
        quantile,
    )


def f_tails(d1, d2, x):
    return beta_tails(d1 / 2, d2 / 2, d1 * x / (d1 * x + d2))


def f_log_density(d1, d2, x):
    a, b = d1 / 2, d2 / 2
    return a * mp.log(d1 / d2) + (a - 1) * mp.log(x) - (a + b) * mp.log1p(d1 * x / d2) - (
        mp.loggamma(a) + mp.loggamma(b) - mp.loggamma(a + b)
    )


def f_reference():
    def quantile(d1, d2, p):
        estimate = stats.f.ppf(float(p), float(d1), float(d2))
        return inverse_tail(lambda x: f_tails(d1, d2, x), p, mp.log(estimate), mp.exp)

    return family_fixtures(
        ["numeratorDegreesOfFreedom", "denominatorDegreesOfFreedom"],
        [
            ((1, 1), (1e-12, 0.01, 1, 30, 1e6), (0.01, 0.5, 0.9, 0.999)),
            ((2, 7), (1e-6, 0.3, 1, 4.5, 60), (1e-6, 0.3, 0.5, 0.95)),
            ((5, 3), (0.001, 0.5, 1, 9, 200), (0.01, 0.5, 0.99)),
            ((10, 10), (0.05, 0.5, 1, 2, 12), (0.001, 0.5, 0.975)),
            ((0.5, 4.5), (1e-9, 0.2, 1, 7, 1e4), (0.05, 0.5, 0.95)),
            ((30, 120), (0.3, 0.9, 1, 1.4, 3), (0.001, 0.5, 0.99)),
            ((1000, 2000), (0.8, 0.95, 1, 1.1, 1.3), (0.01, 0.5, 0.99)),
        ],
        lambda d1, d2, x: (f_log_density(d1, d2, x), *f_tails(d1, d2, x)),
        quantile,
    )


def uniform_reference():
    return family_fixtures(
        ["lowerBound", "upperBound"],
        [
            ((0, 1), (0, 1e-300, 0.3, 0.5, 1 - 2**-53, 1), (1e-300, 0.1, 0.5, 1 - 2**-53)),
            ((-10, 25), (-10, -7, 0, 5, 25), (0.25, 0.75)),
            ((1, 1.000000001), (1, 1.0000000002, 1.000000001), (0.1, 0.6, 0.95)),
        ],
        lambda a, b, x: (-mp.log(b - a), (x - a) / (b - a), (b - x) / (b - a)),
        lambda a, b, p: a + p * (b - a),
    )


def table_reference():
    values = [-3.25, -0.5, 0, 3.75, 19.25]
    probabilities = [0, 0.125, 0.25, 0.625, 0]
    parameters = {"values": values, "probabilities": probabilities}
    paired = list(zip(values, map(mp.mpf, probabilities), strict=True))
    nonzero = [(x, p) for x, p in paired if p > 0]
    cumulative = [sum(p for _, p in nonzero[:index + 1]) for index in range(len(nonzero))]
    evaluation = []
    for x in [-5, *values, 1, 20]:
        mass = sum(p for v, p in paired if v == x)
        evaluation.append({
            "parameters": parameters,
            "x": x,
            "value": decimal(mass),
            "logValue": decimal(mp.log(mass)),
            "cumulativeProbability": decimal(sum(p for v, p in paired if v <= x)),
            "survivalProbability": decimal(sum(p for v, p in paired if v > x)),
        })
    return {
        "evaluation": evaluation,
        "quantiles": [
            {"parameters": parameters, "probability": p, "value": decimal(nonzero[bisect_left(cumulative, p)][0])}
            for p in (0, 0.1, 0.25, 0.75, 1)
        ],
    }


def cross_check(families):
    scipy_distributions = {
        "poisson": lambda p: stats.poisson(mu=p["mean"]),
        "binomial": lambda p: stats.binom(n=p["trials"], p=p["successProbability"]),
        "geometric": lambda p: stats.geom(p=p["successProbability"], loc=-1),
        "hypergeometric": lambda p: stats.hypergeom(p["populationSize"], p["successCount"], p["sampleSize"]),
        "normal": lambda p: stats.norm(loc=p["mean"], scale=p["standardDeviation"]),
        "logNormal": lambda p: stats.lognorm(s=p["logStandardDeviation"], scale=float(mp.exp(p["logMean"]))),
        "gamma": lambda p: stats.gamma(a=p["shape"], scale=1 / p["rate"]),
        "exponential": lambda p: stats.expon(scale=1 / p["rate"]),
        "chiSquared": lambda p: stats.chi2(df=p["degreesOfFreedom"]),
        "beta": lambda p: stats.beta(a=p["alpha"], b=p["beta"]),
        "studentT": lambda p: stats.t(df=p["degreesOfFreedom"]),
        "f": lambda p: stats.f(dfn=p["numeratorDegreesOfFreedom"], dfd=p["denominatorDegreesOfFreedom"]),
        "uniform": lambda p: stats.uniform(loc=p["lowerBound"], scale=p["upperBound"] - p["lowerBound"]),
    }
    for family, make in scipy_distributions.items():
        rows = families[family]["evaluation"]
        parameters = rows[0]["parameters"]
        distribution = make(parameters)
        mass_or_density = distribution.pmf if hasattr(distribution, "pmf") else distribution.pdf
        for row in rows:
            # Cross-check the conventions on one parameter set per family.
            # Double-precision SciPy values are not the extreme-tail oracle.
            lower = float(row["cumulativeProbability"])
            upper = float(row["survivalProbability"])
            if row["parameters"] == parameters and min(lower, upper) > 1e-6:
                assert isclose(distribution.cdf(row["x"]), lower, rel_tol=1e-8), (family, row)
                assert isclose(distribution.sf(row["x"]), upper, rel_tol=1e-8), (family, row)
                assert isclose(mass_or_density(row["x"]), float(row["value"]), rel_tol=1e-8), (family, row)


def main():
    kernel = kernel_fixtures()
    families = {
        "poisson": poisson_reference(),
        "binomial": binomial_reference(),
        "geometric": geometric_reference(),
        "hypergeometric": hypergeometric_reference(),
        "normal": normal_reference(),
        "logNormal": log_normal_reference(),
        "gamma": gamma_reference(),
        "exponential": exponential_reference(),
        "chiSquared": chi_squared_reference(),
        "beta": beta_reference(),
        "studentT": student_t_reference(),
        "f": f_reference(),
        "uniform": uniform_reference(),
        "probabilityTable": table_reference(),
    }
    cross_check(families)

    target = Path(__file__).with_name("reference-values.json")
    repository = target.resolve().parents[4]
    formatted = subprocess.run(
        [str(repository / "node_modules/.bin/oxfmt"), "--stdin-filepath", str(target)],
        input=json.dumps({"kernel": kernel, "families": families}),
        text=True,
        cwd=repository,
        check=True,
        stdout=subprocess.PIPE,
    )
    target.write_text(formatted.stdout, encoding="utf-8")


if __name__ == "__main__":
    main()

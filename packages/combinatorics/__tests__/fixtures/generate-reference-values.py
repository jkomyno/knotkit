# /// script
# requires-python = ">=3.11"
# dependencies = ["mpmath==1.3.0"]
# [tool.uv]
# exclude-newer = "2026-11-19T00:00:00Z"
# ///

import json
import subprocess
from math import comb, factorial
from pathlib import Path

from mpmath import mp


mp.dps = 50


def first_kind_row(n):
    # Coefficients of x(x + 1)...(x + n - 1), from polynomial multiplication.
    coefficients = [1]
    for factor in range(n):
        constant_terms = [factor * coefficient for coefficient in coefficients] + [0]
        shifted_terms = [0] + coefficients
        coefficients = [a + b for a, b in zip(constant_terms, shifted_terms, strict=True)]
    return coefficients


def second_kind(n, k):
    # Count onto assignments by inclusion-exclusion, then divide out block labels.
    return sum((-1) ** (k - j) * comb(k, j) * j**n for j in range(k + 1)) // factorial(k)


def decimal(value):
    return mp.nstr(value, 25, strip_zeros=False)


def count_log(count):
    return decimal(mp.log(count)) if count else "-Infinity"


def build_fixtures():
    rows = []
    bell_numbers = [1]
    for n in range(25):
        binomial = [comb(n, k) for k in range(n + 1)]
        first_kind = first_kind_row(n)
        partitions = [second_kind(n, k) for k in range(n + 1)]
        rows.append(
            {
                "n": n,
                "factorial": str(factorial(n)),
                "logFactorial": count_log(factorial(n)),
                "binomial": list(map(str, binomial)),
                "logBinomial": list(map(count_log, binomial)),
                "firstKind": list(map(str, first_kind)),
                "logFirstKind": list(map(count_log, first_kind)),
                "secondKind": list(map(str, partitions)),
                "logSecondKind": list(map(count_log, partitions)),
                "bell": str(bell_numbers[n]),
                "logBell": count_log(bell_numbers[n]),
            }
        )
        bell_numbers.append(sum(comb(n, k) * bell_numbers[k] for k in range(n + 1)))

    factorial_logs = []
    binomial_logs = []
    for n in [169, 170, 171, 172, 1024, 2048, 10**9, 10**12, 10**15, 2**53 - 1]:
        numerator = mp.loggamma(n + 1)
        factorial_logs.append({"n": n, "log": decimal(numerator)})
        small_choices = [1, 2, 8, 9, 16]
        choices = [*small_choices, n // 2] if n < 10**9 else [1, 2, 10**3, 10**6, n // 2]
        for k in choices:
            log_binomial = numerator - mp.loggamma(k + 1) - mp.loggamma(n - k + 1)
            binomial_logs.append({"n": n, "k": k, "log": decimal(log_binomial)})

    return {
        "rows": rows,
        "factorialLogs": factorial_logs,
        "binomialLogs": binomial_logs,
        "secondKindOverflow": {"n": 500, "k": 250, "log": count_log(second_kind(500, 250))},
    }


def main():
    fixture = Path(__file__).resolve().with_name("reference-values.json")
    root = fixture.parents[4]
    formatted = subprocess.run(
        [root / "node_modules" / ".bin" / "oxfmt", f"--stdin-filepath={fixture}"],
        input=json.dumps(build_fixtures(), indent=2).encode(),
        stdout=subprocess.PIPE,
        cwd=root,
        check=True,
    )
    fixture.write_bytes(formatted.stdout)


if __name__ == "__main__":
    main()

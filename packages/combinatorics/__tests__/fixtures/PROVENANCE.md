# Combinatorics reference values

Run `uv run packages/combinatorics/__tests__/fixtures/generate-reference-values.py` from the repository root after
`bun install`. The script uses uv 0.13.8, Python 3.11 or later, mpmath 1.3.0 at 50 decimal digits, and the repository's
pinned oxfmt. Tests read the generated JSON and require no Python environment.

The exact fixtures cover every entry through row 24. Python's built-in factorial and combination functions give the
first two counts. First-kind fixtures multiply the rising factorial as a polynomial. Second-kind fixtures count onto
maps by inclusion-exclusion and divide by the permutations of the block labels. The Bell fixtures use the binomial
transform. See [DLMF §26.8](https://dlmf.nist.gov/26.8) and [DLMF §26.7](https://dlmf.nist.gov/26.7).

Small logarithms use the exact integers with mpmath's logarithm. The large logarithms use mpmath's log-gamma at positive
integer arguments including `n + 1`. Logarithms use 25 significant decimal digits for finite nonzero values. Exact
integers are decimal strings. A log of zero is recorded as `"-Infinity"`. The second-kind logarithm at `(500, 250)` uses
the exact count to check a value beyond the range of a double.
[mpmath log-gamma documentation](https://mpmath.org/doc/current/functions/gamma.html#loggamma)

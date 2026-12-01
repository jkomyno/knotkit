# `knotkit/combinatorics`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/combinatorics/)

Count combinations, permutations by cycle count, and set partitions with exact `bigint` results. Use the logarithmic
functions to work with counts beyond the floating-point range, including factorials and binomial coefficients whose
inputs reach `Number.MAX_SAFE_INTEGER`. List the combinations themselves in lexicographic order, as fresh arrays or by
stepping one array in place, step through the orderings of a list, including one with repeated values, and step through
every choice of one option per slot.

## Install

```bash
npm install knotkit
```

`knotkit/combinatorics` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { logBinomialCoefficient, stirlingFirstKindRow, stirlingSecondKind } from 'knotkit/combinatorics'

stirlingFirstKindRow(4) // [0n, 6n, 11n, 6n, 1n]
stirlingSecondKind(4, 2) // 7n partitions into two blocks
logBinomialCoefficient(1e15, 1) // 34.538776394910684
```

```ts
import { combinations, nextCombination } from 'knotkit/combinatorics'

const team = ['Ada', 'Grace', 'Linus', 'Ken']

for (const pair of combinations(team.length, 2)) {
  console.log(pair.map((index) => team[index]).join(' + ')) // Ada + Grace, Ada + Linus, …, Linus + Ken
}

const trio = [0, 1, 2]

do {
  console.log(trio.join()) // 0,1,2  0,1,3  0,2,3  1,2,3: one array, rewritten in place
} while (nextCombination(trio, team.length))
```

```ts
import { nextPermutation } from 'knotkit/combinatorics'

const route = [0, 1, 1, 2]

do {
  console.log(route.join('')) // 0112, 0121, 0211, 1012, …, 2110: 12 distinct orderings, not 24
} while (nextPermutation(route))
```

```ts
import { nextTuple } from 'knotkit/combinatorics'

const widths = [2, 4, 8]
const choice = [0, 0]

do {
  console.log(choice.map((index) => widths[index]).join(' × ')) // 2 × 2, 2 × 4, 2 × 8, 4 × 2, …, 8 × 8
} while (nextTuple(choice, [widths.length, widths.length]))
```

### Demo

Compare how quickly each counting function grows before choosing an exact or logarithmic result.

Run from a repository checkout.

```sh
bun run demo:combinatorics
```

![Counts of orderings, partitions, and half-size subsets for 2 to 20 items on a log scale. Orderings pass one billion at 13 items and partitions at 15; half-size subsets stay below it through 20.](./figures/search-space-growth.png)

The figure evaluates the log-count functions on inputs from 2 to 20, and the exact functions find where each count first
passes one billion. Use the exact functions for integer counts and the log functions to compare search-space sizes
without materializing large counts.

![Positions changed per step. nextCombination, choosing half of 2 to 20 items, averages about 1.5 while its worst step rewrites all k positions; nextPermutation over 2 to 10 items levels off near 2.63, and nextTuple over binary digits near 2.](./figures/successor-work.png)

The second figure steps through every combination of half the items, every ordering of up to 10 items, and every binary
tuple of up to 20 digits, and counts the array positions each step changes. Most steps change only the last few
positions, so the means stay under 3 even when a single step rewrites the whole array.

## Terms

- n is the number of items, and k is the number of cycles, blocks, or chosen items.
- `factorial(n)` counts the permutations of n items.
- `binomialCoefficient(n, k)` counts the combinations of k from n items: unordered selections of k distinct items.
- A combination is written as k strictly increasing item indices from 0 to n − 1. Lexicographic order compares two
  combinations at their first differing position, so `[0, 1, 4]` comes before `[0, 2, 3]`.
- `nextPermutation(values)` rewrites an array of numbers to the next arrangement in lexicographic order. Equal values
  are interchangeable, so `[1, 1, 2]` has three arrangements, not six. After the last arrangement, in descending order,
  it sorts the values ascending and returns `false`. To permute other items, permute numeric ranks that give equal items
  the same rank; permuting their indices treats every item as distinct.
- A tuple is m digits, where `digits[i]` picks one of `radices[i]` options. `nextTuple(digits, radices)` counts like an
  odometer whose last digit turns fastest, so it visits the Cartesian product of the option lists in lexicographic
  order. After the last tuple it rewrites every digit to 0 and returns `false`.
- `combinations(n, k)` yields each combination as a new array the caller owns.
- `nextCombination(indices, n)` rewrites a combination to its lexicographic successor. After the last combination it
  rewrites `indices` to the first one, `[0, 1, …, k − 1]`, and returns `false`.
- `stirlingFirstKind(n, k)` counts the permutations of n items with exactly k cycles. These are the unsigned Stirling
  numbers of the first kind; the signed numbers differ by a factor of (−1)^(n − k).
- `stirlingSecondKind(n, k)` counts the partitions of n items into exactly k non-empty blocks, and `bellNumber(n)`
  counts the partitions across every block count.
- "First kind" and "second kind" are the literature's numbering of the two Stirling families. They are unrelated to the
  `kind` discriminant that other Knotkit packages use to name layouts.

## API

| Export                                                                          | Returns                            | Counts or evaluates                                          |
| ------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------ |
| `factorial(n)`                                                                  | `bigint`                           | Permutations of all n items                                  |
| `binomialCoefficient(n, k)`                                                     | `bigint`                           | Combinations of k from n items                               |
| `combinations(n, k)`                                                            | `IterableIterator<number[], void>` | Each combination of k from n items as a fresh index array    |
| `nextCombination(indices, n)`                                                   | `boolean`                          | Steps `indices` in place; `false` after the last combination |
| `nextPermutation(values)`                                                       | `boolean`                          | Steps `values` in place; `false` after the last arrangement  |
| `nextTuple(digits, radices)`                                                    | `boolean`                          | Steps `digits` in place; `false` after the last tuple        |
| `stirlingFirstKind(n, k)`                                                       | `bigint`                           | Permutations of n items with k cycles                        |
| `stirlingFirstKindRow(n)`                                                       | `readonly bigint[]`                | Unsigned first-kind counts for k from 0 through n            |
| `stirlingSecondKind(n, k)`                                                      | `bigint`                           | Partitions of n items into k non-empty blocks                |
| `stirlingSecondKindRow(n)`                                                      | `readonly bigint[]`                | Second-kind counts for k from 0 through n                    |
| `bellNumber(n)`                                                                 | `bigint`                           | Set partitions of n items across all block counts            |
| `logFactorial(n)`, `logBinomialCoefficient(n, k)`                               | `number`                           | Natural logarithms for any non-negative safe integer input   |
| `logStirlingFirstKind(n, k)`, `logStirlingSecondKind(n, k)`, `logBellNumber(n)` | `number`                           | Natural logarithms within the exact count limit              |

Every count argument is a non-negative safe integer. `combinations` and `nextCombination` accept any such n, because
they never form a count. `combinations(n, k)` yields nothing for k > n. `COMBINATORICS_MAX_COUNT` is the maximum n for
the exact functions and the Stirling and Bell logarithms. A request with k > n within a function's input domain returns
`0n`, or `-Infinity` in log space. Each count at n = k = 0 is one.

## Errors

`CombinatoricsInvalidInputError` extends `InvalidInputError` from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit). Its `moduleName` is `'knotkit/combinatorics'` and its codes
appear in `COMBINATORICS_INVALID_INPUT_ERROR_CODES` and `COMBINATORICS_ERROR_CODES`.

| Code                  | When it is thrown                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `INVALID_COUNT`       | n or k is negative, fractional, or outside the safe integer range                                                |
| `COUNT_TOO_LARGE`     | n exceeds `COMBINATORICS_MAX_COUNT` for a bounded function, or `combinations` gets a k ≤ n above 2^32 − 1        |
| `INVALID_COMBINATION` | `indices` is longer than n, or is not strictly increasing integers from 0 to n − 1                               |
| `INVALID_PERMUTATION` | a value passed to `nextPermutation` is NaN or not a number                                                       |
| `INVALID_TUPLE`       | `digits` and `radices` differ in length, a radix is not a positive safe integer, or a digit is outside its radix |

## Performance

The full Stirling rows and the Bell triangle use O(n²) arithmetic operations and O(n) stored bigints. A single Stirling
number computes only the columns through k, using O(nk) operations and O(k) stored bigints. Factorial uses O(n)
multiplications. The exact binomial coefficient uses O(min(k, n − k)) multiplications and divisions. `logFactorial` and
`logBinomialCoefficient` have constant-time paths for large inputs. The cost of a bigint operation grows with the number
of bits it processes.

`nextCombination` checks every index and so reads all k positions per call, but it writes only the position it advances
and the suffix after it. Visiting all C(n, k) combinations allocates nothing. `combinations` copies each one into a new
array. On an Apple M1 Pro with Bun 1.4.4, visiting all 184,756 combinations of 10 from 20 items took a median 1.84 ms
with `nextCombination`, about 10 ns per step, and 4.50 ms with `combinations`. `nextPermutation` also checks every
value, then writes the pivot and the suffix it reverses; visiting all 362,880 orderings of 9 items took a median 2.73
ms, about 7.5 ns per step. `nextTuple` took 3.48 ms for all 262,144 tuples of nine radix-4 digits, about 13 ns per step,
including the check of the nine digits and radices.

Each step checks its whole array, so a solver loop that already does O(m) work per tuple pays for a second O(m) pass on
every step. The exhaustive bit-width allocation search keeps its own odometer for that reason. Use `combinations` when
the loop keeps or passes on each combination, and `nextCombination` when it reads each one and moves on.

At `COMBINATORICS_MAX_COUNT = 2048`, median full-row times on an Apple M1 Pro with Bun 1.4.4 were 680 ms for the first
kind and 585 ms for the second, over seven measured runs per kind.

Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/combinatorics` to
measure the full rows at the exported limit, exact counts, the large-input log paths, and a full combination sweep.
[Benchmark suite](./__tests__/bench/combinatorics.bench.ts)

## How it works

A new item either starts a singleton or joins an existing group. In the first kind, it can join a cycle after any of the
n − 1 existing items. In the second kind, it can join any of the k existing blocks. Both recurrences start with one
empty arrangement. Updating a row from right to left preserves the previous row's two inputs until they have both been
consumed.

```text
           k →    0  1  2  3  4     0  1  2  3  4
                  first kind        second kind
           n = 0  1                 1
               1  0  1              0  1
               2  0  1  1           0  1  1
               3  0  2  3  1        0  1  3  1
               4  0  6 11  6  1     0  1  7  6  1
```

In the Bell triangle, each row starts with the last value of the previous row. A subsequent column adds the value to its
left to the previous row's preceding column. The first value of row n is the Bell number.

`nextCombination` finds the rightmost position that can still grow. Position i holds at most n − k + i, so the scan
skips the suffix already at its maximum. It increments that position and resets every later one to the smallest value
that keeps the indices increasing. When no position can grow, the combination was the last one.

```text
n = 5, k = 3     [0, 3, 4]   positions 2 and 1 are at their maximum, 4 and 3
                  ↑          position 0 can grow from 0 to 1
                 [1, 2, 3]   the suffix restarts just above it
```

`nextPermutation` is the algorithm of C++ `std::next_permutation`. The longest descending suffix is already the last
arrangement of its values. The value just before it, the pivot, swaps with the rightmost suffix value larger than it,
and reversing the suffix makes it ascending again, its first arrangement. Comparing with `>=` and `<=` instead of `>`
and `<` treats equal values as one, which is what skips duplicate arrangements.

```text
[1, 3, 5, 4, 2]   the suffix 5, 4, 2 descends; the pivot is 3
[1, 4, 5, 3, 2]   swap 3 with 4, the rightmost suffix value above it
[1, 4, 2, 3, 5]   reverse the suffix
```

`nextTuple` adds one to the last digit and carries: a digit that reaches its radix resets to 0 and the digit before it
is incremented. A binary tuple therefore counts in binary, changing two digits per step on average.

For Stirling and Bell logarithms, retaining the top 53 bits of a large count and adding the shift times ln 2 keeps the
result finite. `logFactorial` uses exact factorials through 170 and a Stirling expansion above that. For large binomial
coefficients, the factored logarithmic ratio uses `Math.log1p(-k / n)` after taking the smaller of k and n − k. This
keeps the low-order terms that would otherwise be lost by subtracting log-factorials of close arguments.

## References

- [NIST DLMF §26.8](https://dlmf.nist.gov/26.8) for Stirling numbers and their recurrences.
- [NIST DLMF §26.7](https://dlmf.nist.gov/26.7) for Bell numbers.
- [NIST DLMF §5.11](https://dlmf.nist.gov/5.11) for the Stirling expansion.
- [Generating all K-combinations](https://cp-algorithms.com/combinatorics/generating_combinations.html) for the
  lexicographic successor.
- Knuth, _The Art of Computer Programming_, Volume 4A, §7.2.1.2, Algorithm L, for lexicographic permutations of a
  multiset.
- [Reference fixtures](./__tests__/fixtures/PROVENANCE.md) for exact Python arithmetic and high-precision mpmath checks.

## License

`knotkit/combinatorics` is available under the [MIT License](../LICENSE).

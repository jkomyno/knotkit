import fc from 'fast-check'
import { test } from 'vitest'
import { type Order, numberOrder, stringOrder } from 'src'

/**
 * Numbers spanning the whole domain `numberOrder` must total over: finite
 * doubles from `fc.double()` (infinities included by default), plus `-0` and
 * `NaN` pinned as constants so every run exercises the two boundary rules
 * the arbitrary cannot guarantee on its own.
 */
const numericValueArb = fc.oneof(fc.double(), fc.constant(-0), fc.constant(Number.NaN))

const numericValuesArb = fc.array(numericValueArb, { maxLength: 64 })

const stringValuesArb = fc.array(fc.string({ maxLength: 16 }), { maxLength: 64 })

/**
 * Check that `values` never decreases front to back under `order`. Used on
 * the output of a sort driven by `order` itself: a comparator that violates
 * transitivity can still answer single comparisons consistently, but the
 * sorted arrangement it produces betrays it.
 */
function isNondecreasing<T>(values: readonly T[], order: Order<T>): boolean {
  return values.every((value, index) => index === 0 || order(values[index - 1], value) <= 0)
}

/**
 * An independent numeric oracle built on plain JavaScript comparison
 * semantics with `NaN` handled explicitly (NaN sorts last, matching
 * `numberOrder`'s total rule). Unlike a sort driven by the order under test,
 * this oracle cannot pass vacuously: a non-total `NaN` rule — the one the
 * old `@knotkit/core` shipped, returning `0` for every `NaN` comparison —
 * sorts `NaN` differently than `[...values].toSorted(...)` would under the
 * current rule, so the deep-equality fails.
 */
function oracleSortedNumbers(values: readonly number[]): number[] {
  const finite = values.filter((value) => !Number.isNaN(value)).toSorted((a, b) => a - b)

  return [...finite, ...values.filter((value) => Number.isNaN(value))]
}

/**
 * Assert the comparator laws of a total order — reflexivity, antisymmetry,
 * explicit chain transitivity in both the strict and the equal direction,
 * and a sorted arrangement — for generated values, duplicates included.
 */
function assertTotalOrderLaws<T>(order: Order<T>, valuesArb: fc.Arbitrary<readonly T[]>): void {
  test('is reflexive', () => {
    fc.assert(fc.property(valuesArb, (values) => values.every((value) => order(value, value) === 0)))
  })

  test('is antisymmetric', () => {
    fc.assert(
      fc.property(valuesArb, (values) =>
        // `0 === -0` holds numerically, so equal pairs satisfy this too.
        values.every((self) => values.every((that) => order(self, that) === -order(that, self))),
      ),
    )
  })

  test('produces a nondecreasing arrangement when driving a sort', () => {
    fc.assert(
      fc.property(valuesArb, (values) =>
        isNondecreasing(
          values.toSorted((self, that) => order(self, that)),
          order,
        ),
      ),
    )
  })

  /**
   * Explicit transitivity over generated triples. The sorted-arrangement
   * check above is vacuous for a comparator that equates everything with a
   * pivot (the old `NaN` rule equated `NaN` with every finite number):
   * every arrangement such a comparator blesses is also nondecreasing under
   * it. Raw triples catch that — `a < b` and `b < c` must force `a < c`,
   * and `a ~ b` with `b ~ c` must force `a ~ c`, exactly the chains the old
   * rule broke (`3 ~ NaN`, `NaN ~ 1`, yet `3 > 1`).
   */
  test('holds strict-chain and equal-chain transitivity', () => {
    fc.assert(
      fc.property(
        fc.tuple(valuesArb, valuesArb).map(([left, right]) => [left, right] as const),
        ([left, right]) => {
          const pool = [...left, ...right]

          for (let i = 0; i + 2 < Math.min(pool.length, 8); i += 3) {
            const a = pool[i]
            const b = pool[i + 1]
            const c = pool[i + 2]

            if (order(a, b) < 0 && order(b, c) < 0 && order(a, c) >= 0) {
              return false
            }

            if (order(a, b) === 0 && order(b, c) === 0 && order(a, c) !== 0) {
              return false
            }
          }

          return true
        },
      ),
    )
  })
}

describe('numberOrder', () => {
  assertTotalOrderLaws(numberOrder, numericValuesArb)

  /**
   * The independent-oracle agreement: sorting with `numberOrder` must
   * produce the same multiset arrangement as the plain-JS oracle (finite
   * numbers ascending, then all `NaN`s). The old non-total rule returned 0
   * for any `NaN` comparison; `toSorted` under that rule leaves `NaN` in an
   * arbitrary position relative to finite numbers, so agreement fails.
   */
  test('agrees with an independent NaN-last sort oracle', () => {
    fc.assert(
      fc.property(numericValuesArb, (values) => {
        const underOrder = values.toSorted((self, that) => numberOrder(self, that))
        const oracle = oracleSortedNumbers(values)

        // NaN-vs-NaN positions are indistinguishable; compare positionally with
        // NaN-aware equality rather than deep-equal.
        return (
          underOrder.length === oracle.length &&
          underOrder.every((value, index) => {
            const expected = oracle[index]

            return Number.isNaN(value) ? Number.isNaN(expected) : value === expected
          })
        )
      }),
    )
  })
})

describe('stringOrder', () => {
  assertTotalOrderLaws(stringOrder, stringValuesArb)
})

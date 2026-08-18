import { fc, test } from '@fast-check/vitest'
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
  return values.every((value, index) => index === 0 || order(values[index - 1], value) !== 1)
}

/**
 * Assert the three comparator laws of a total order — reflexivity,
 * antisymmetry, and transitivity observed through a sorted-oracle — for
 * generated values, duplicates included.
 */
function assertTotalOrderLaws<T>(order: Order<T>, valuesArb: fc.Arbitrary<readonly T[]>): void {
  test.prop([valuesArb])('is reflexive', (values) => values.every((value) => order(value, value) === 0))

  test.prop([valuesArb])('is antisymmetric', (values) =>
    // `0 === -0` holds numerically, so equal pairs satisfy this too.
    values.every((self) => values.every((that) => order(self, that) === -order(that, self))),
  )

  test.prop([valuesArb])('produces a nondecreasing arrangement when driving a sort', (values) =>
    isNondecreasing(
      values.toSorted((self, that) => order(self, that)),
      order,
    ),
  )
}

describe('numberOrder', () => {
  assertTotalOrderLaws(numberOrder, numericValuesArb)
})

describe('stringOrder', () => {
  assertTotalOrderLaws(stringOrder, stringValuesArb)
})

import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { type Order, numberOrder, stringOrder } from '../../src'

const numericValueArb = fc.oneof(fc.double(), fc.constant(-0), fc.constant(Number.NaN))

const numericValuesArb = fc.array(numericValueArb, { maxLength: 64 })

const stringValuesArb = fc.array(fc.string({ maxLength: 16 }), { maxLength: 64 })

function isNondecreasing<T>(values: readonly T[], order: Order<T>): boolean {
  return values.every((value, index) => index === 0 || order(values[index - 1], value) <= 0)
}

function oracleSortedNumbers(values: readonly number[]): number[] {
  const finite = values.filter((value) => !Number.isNaN(value)).toSorted((a, b) => a - b)

  return [...finite, ...values.filter((value) => Number.isNaN(value))]
}

function assertTotalOrderLaws<T>(order: Order<T>, valuesArb: fc.Arbitrary<readonly T[]>): void {
  test('is reflexive', () => {
    fc.assert(fc.property(valuesArb, (values) => values.every((value) => order(value, value) === 0)))
  })

  test('is antisymmetric', () => {
    fc.assert(
      fc.property(valuesArb, (values) =>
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

  test('agrees with an independent NaN-last sort oracle', () => {
    fc.assert(
      fc.property(numericValuesArb, (values) => {
        const underOrder = values.toSorted((self, that) => numberOrder(self, that))
        const oracle = oracleSortedNumbers(values)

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

import { expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  combinationCursor,
  nextCombination,
  nextPermutation,
  nextTuple,
  permutationCursor,
  tupleCursor,
} from '../../src'

const options = { seed: 9182, numRuns: 64 }

function sameSteps(
  cursor: { current: readonly number[]; step: () => boolean },
  start: number[],
  next: (values: number[]) => boolean,
): void {
  const reference = [...start]

  expect(cursor.current).toEqual(reference)

  for (let stepped = true; stepped;) {
    stepped = next(reference)

    expect(cursor.step()).toBe(stepped)
    expect(cursor.current).toEqual(reference)
  }
}

it('takes exactly the steps of the checked function it replaces', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 9 }).chain((n) => fc.tuple(fc.constant(n), fc.integer({ min: 0, max: n }))),
      fc.array(fc.integer({ min: -2, max: 3 }), { maxLength: 6 }),
      fc.array(fc.integer({ min: 1, max: 3 }), { maxLength: 5 }),
      ([n, k], values, radices) => {
        sameSteps(
          combinationCursor(n, k),
          Array.from({ length: k }, (_, index) => index),
          (indices) => nextCombination(indices, n),
        )
        sameSteps(
          permutationCursor(values),
          values.toSorted((left, right) => left - right),
          nextPermutation,
        )
        sameSteps(
          tupleCursor(radices),
          radices.map(() => 0),
          (digits) => nextTuple(digits, radices),
        )
      },
    ),
    options,
  )
})

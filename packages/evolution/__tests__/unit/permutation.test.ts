import fc from 'fast-check'
import { describe, expect, it, test } from 'bun:test'
import { inversionMutation, orderCrossover, rotateLeftMutation, rotateRightMutation, swapMutation } from '../../src'
import { splitmix32 } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'

interface CrossoverCase {
  readonly first: readonly number[]
  readonly second: readonly number[]
  readonly cut: readonly [number, number]
}

interface MutationCase {
  readonly values: number[]
  readonly first: number
  readonly second: number
}

const crossoverCaseArb = fc
  .uniqueArray(fc.integer(), { minLength: 1, maxLength: 24 })
  .chain((first) =>
    fc.record({
      first: fc.constant(first),
      seed: fc.integer(),
      cutStart: fc.integer({ min: 0, max: first.length - 1 }),
      cutEnd: fc.integer({ min: 0, max: first.length - 1 }),
    }),
  )
  .map(({ first, seed, cutStart, cutEnd }): CrossoverCase => ({
    first,
    second: shuffled(splitmix32(seed), first),
    cut: [Math.min(cutStart, cutEnd), Math.max(cutStart, cutEnd)],
  }))

const mutationCaseArb = fc.array(fc.integer(), { minLength: 1, maxLength: 64 }).chain((values) =>
  fc.record({
    values: fc.constant(values),
    first: fc.integer({ min: 0, max: values.length - 1 }),
    second: fc.integer({ min: 0, max: values.length - 1 }),
  }),
)

function sorted(values: readonly number[]): number[] {
  return [...values].toSorted((left, right) => left - right)
}

function crossoverInvariant(input: CrossoverCase): boolean {
  const firstBefore = [...input.first]
  const secondBefore = [...input.second]
  const [firstChild, secondChild] = orderCrossover(input.first, input.second, input.cut)
  const replay = orderCrossover(input.first, input.second, input.cut)

  return (
    firstChild.length === input.first.length &&
    secondChild.length === input.second.length &&
    new Set(firstChild).size === firstChild.length &&
    new Set(secondChild).size === secondChild.length &&
    sorted(firstChild).every((value, index) => value === sorted(input.first)[index]) &&
    sorted(secondChild).every((value, index) => value === sorted(input.second)[index]) &&
    input.first.every((value, index) => value === firstBefore[index]) &&
    input.second.every((value, index) => value === secondBefore[index]) &&
    firstChild.every((value, index) => value === replay[0][index]) &&
    secondChild.every((value, index) => value === replay[1][index])
  )
}

function mutationInvariant(input: MutationCase): boolean {
  const original = [...input.values]
  const lower = Math.min(input.first, input.second)
  const upper = Math.max(input.first, input.second)
  const outputs = [
    swapMutation(input.values, input.first, input.second),
    inversionMutation(input.values, input.first, input.second),
    rotateLeftMutation(input.values, lower, upper),
    rotateRightMutation(input.values, lower, upper),
  ]
  const expected = sorted(input.values)

  return (
    outputs.every(
      (output) =>
        output !== input.values &&
        output.length === input.values.length &&
        sorted(output).every((value, index) => value === expected[index]),
    ) && input.values.every((value, index) => value === original[index])
  )
}

describe('orderCrossover', () => {
  it('fills both children in the opposite parent cyclic order', () => {
    const first = [1, 2, 3, 4, 5, 6, 7, 8]
    const second = [3, 7, 5, 1, 6, 8, 2, 4]

    expect(orderCrossover(first, second, [2, 4])).toEqual([
      [1, 6, 3, 4, 5, 8, 2, 7],
      [3, 4, 5, 1, 6, 7, 8, 2],
    ])
    expect(first).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(second).toEqual([3, 7, 5, 1, 6, 8, 2, 4])
  })

  it('supports cuts at both array edges', () => {
    expect(orderCrossover([0, 1, 2, 3], [2, 3, 0, 1], [0, 0])).toEqual([
      [0, 3, 1, 2],
      [2, 1, 3, 0],
    ])
    expect(orderCrossover([0, 1, 2, 3], [2, 3, 0, 1], [3, 3])).toEqual([
      [2, 0, 1, 3],
      [0, 2, 3, 1],
    ])
  })

  test('preserves unique domains, parent immutability, and deterministic output', () => {
    fc.assert(fc.property(crossoverCaseArb, crossoverInvariant))
  })

  it.each([
    { first: [0, 1], second: [0], cut: [0, 0], code: 'UNEQUAL_PARENT_DOMAIN' },
    { first: [0, 1], second: [0, 2], cut: [0, 0], code: 'UNEQUAL_PARENT_DOMAIN' },
    { first: [0, 0], second: [0, 1], cut: [0, 0], code: 'DUPLICATE_ELEMENT' },
    { first: [0, 1], second: [0, 1], cut: [-1, 0], code: 'INVALID_CUT' },
    { first: [0, 1], second: [0, 1], cut: [1, 0], code: 'INVALID_CUT' },
    { first: [0, 1], second: [0, 1], cut: [0, 2], code: 'INVALID_CUT' },
  ])('rejects invalid parents or cuts: $code', ({ first, second, cut, code }) => {
    expect(() => orderCrossover(first, second, cut as [number, number])).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/evolution', _tag: 'InvalidInputError', code }),
    )
  })

  it('uses SameValueZero equality for domains', () => {
    const [child] = orderCrossover([Number.NaN, 1], [1, Number.NaN], [0, 0])

    expect(child).toEqual([Number.NaN, 1])
    expect(() => orderCrossover([Number.NaN, Number.NaN], [Number.NaN, 1], [0, 0])).toThrowError(
      expect.objectContaining({ code: 'DUPLICATE_ELEMENT' }),
    )
  })

  it('rejects non-array permutation inputs with the package error', () => {
    const invalid = new Set([0, 1]) as unknown as readonly number[]

    expect(() => orderCrossover(invalid, [0, 1], [0, 0])).toThrowError(
      expect.objectContaining({ code: 'INVALID_PERMUTATION' }),
    )
    expect(() => swapMutation(invalid, 0, 1)).toThrowError(expect.objectContaining({ code: 'INVALID_PERMUTATION' }))
  })
})

describe('permutation mutations', () => {
  it('applies each operator to the inclusive segment', () => {
    const values = [0, 1, 2, 3]

    expect(swapMutation(values, 1, 3)).toEqual([0, 3, 2, 1])
    expect(swapMutation(values, 3, 1)).toEqual([0, 3, 2, 1])
    expect(rotateLeftMutation(values, 1, 3)).toEqual([0, 2, 3, 1])
    expect(rotateRightMutation(values, 1, 3)).toEqual([0, 3, 1, 2])
    expect(inversionMutation(values, 1, 3)).toEqual([0, 3, 2, 1])
    expect(inversionMutation(values, 3, 1)).toEqual([0, 3, 2, 1])
    expect(values).toEqual([0, 1, 2, 3])
  })

  it('returns fresh arrays for single-element segments', () => {
    const values = [0, 1, 2]
    const outputs = [
      swapMutation(values, 1, 1),
      rotateLeftMutation(values, 1, 1),
      rotateRightMutation(values, 1, 1),
      inversionMutation(values, 1, 1),
    ]

    expect(outputs).toEqual([values, values, values, values])
    expect(outputs.every((output) => output !== values)).toBe(true)
  })

  test('preserves the input multiset without mutation', () => {
    fc.assert(fc.property(mutationCaseArb, mutationInvariant))
  })

  it.each([
    { mutate: swapMutation, first: -1, second: 0 },
    { mutate: inversionMutation, first: 0, second: 3 },
    { mutate: rotateLeftMutation, first: 2, second: 1 },
    { mutate: rotateRightMutation, first: 0.5, second: 1 },
  ])('rejects invalid indices', ({ mutate, first, second }) => {
    expect(() => mutate([0, 1, 2], first, second)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/evolution', _tag: 'InvalidInputError', code: 'INVALID_INDEX' }),
    )
  })
})

import fc from 'fast-check'
import { describe, expect, it, test } from 'bun:test'
import { shuffled } from '../../src'
import { splitmix32 } from 'knotkit/prng'
import { sourceFromDraws } from './helpers/scripted-source'

describe('shuffled', () => {
  test('preserves the multiset and leaves the input unchanged', () => {
    fc.assert(
      fc.property(fc.integer(), fc.array(fc.integer(), { maxLength: 128 }), (seed, values) => {
        const before = values.slice()
        const result = shuffled(splitmix32(seed), values)
        const sortedInput = values.toSorted((left, right) => left - right)
        const sortedResult = result.toSorted((left, right) => left - right)

        return (
          values.every((value, index) => value === before[index]) &&
          sortedInput.length === sortedResult.length &&
          sortedInput.every((value, index) => value === sortedResult[index])
        )
      }),
    )
  })

  test('replays a seeded shuffle', () => {
    fc.assert(
      fc.property(fc.integer(), fc.array(fc.integer(), { maxLength: 128 }), (seed, values) => {
        const left = shuffled(splitmix32(seed), values)
        const right = shuffled(splitmix32(seed), values)

        return left.length === right.length && left.every((value, index) => value === right[index])
      }),
    )
  })

  it('produces every permutation of three values exactly once over its outcome space', () => {
    const values = ['a', 'b', 'c']
    const produced = new Map<string, number>()

    for (let firstDraw = 0; firstDraw < 3; firstDraw += 1) {
      for (let secondDraw = 0; secondDraw < 2; secondDraw += 1) {
        const key = shuffled(sourceFromDraws([firstDraw, secondDraw]), values).join('')

        produced.set(key, (produced.get(key) ?? 0) + 1)
      }
    }

    expect(produced.size).toBe(6)
    expect([...produced.values()]).toEqual([1, 1, 1, 1, 1, 1])
    expect([...produced.keys()].toSorted()).toEqual(['abc', 'acb', 'bac', 'bca', 'cab', 'cba'])
  })

  it('follows the scripted Fisher-Yates swaps', () => {
    const values = ['a', 'b', 'c', 'd']

    expect(shuffled(sourceFromDraws([1, 0, 1]), values)).toEqual(['c', 'd', 'a', 'b'])
    expect(values).toEqual(['a', 'b', 'c', 'd'])
  })
})

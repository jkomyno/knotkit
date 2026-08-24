import { fc, test } from '@fast-check/vitest'
import { shuffled } from 'src'
import { splitmix32 } from '@knotkit/prng'
import { sourceFromDraws } from './helpers/scripted-source'

describe('shuffled', () => {
  test.prop([fc.integer(), fc.array(fc.integer(), { maxLength: 128 })])(
    'preserves the multiset and leaves the input unchanged',
    (seed, values) => {
      const before = values.slice()
      const result = shuffled(splitmix32(seed), values)
      const sortedInput = values.toSorted((left, right) => left - right)
      const sortedResult = result.toSorted((left, right) => left - right)

      return (
        values.every((value, index) => value === before[index]) &&
        sortedInput.length === sortedResult.length &&
        sortedInput.every((value, index) => value === sortedResult[index])
      )
    },
  )

  test.prop([fc.integer(), fc.array(fc.integer(), { maxLength: 128 })])('replays a seeded shuffle', (seed, values) => {
    const left = shuffled(splitmix32(seed), values)
    const right = shuffled(splitmix32(seed), values)

    return left.length === right.length && left.every((value, index) => value === right[index])
  })

  it('follows the scripted Fisher-Yates swaps', () => {
    const values = ['a', 'b', 'c', 'd']

    expect(shuffled(sourceFromDraws([1, 0, 1]), values)).toEqual(['c', 'd', 'a', 'b'])
    expect(values).toEqual(['a', 'b', 'c', 'd'])
  })
})

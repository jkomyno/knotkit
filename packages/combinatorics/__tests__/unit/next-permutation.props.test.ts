import { expect, it } from 'bun:test'
import fc from 'fast-check'
import { factorial, nextPermutation } from '../../src'

const options = { seed: 5521, numRuns: 64 }

function sortedArrangements(values: readonly number[]): number[][] {
  if (values.length === 0) {
    return [[]]
  }

  const seen = new Map<string, number[]>()

  for (let position = 0; position < values.length; position += 1) {
    const rest = values.filter((_, index) => index !== position)

    for (const tail of sortedArrangements(rest)) {
      const arrangement = [values[position], ...tail]

      seen.set(arrangement.join(','), arrangement)
    }
  }

  return [...seen.values()].toSorted((left, right) => {
    const first = left.findIndex((value, index) => value !== right[index])

    return first < 0 ? 0 : left[first] - right[first]
  })
}

function distinctArrangements(values: readonly number[]): bigint {
  const multiplicities = new Map<number, number>()

  for (const value of values) {
    multiplicities.set(value, (multiplicities.get(value) ?? 0) + 1)
  }

  return [...multiplicities.values()].reduce((count, repeat) => count / factorial(repeat), factorial(values.length))
}

const multisets = fc.array(fc.integer({ min: -2, max: 3 }), { maxLength: 7 })

it('agrees with an independent sorted, deduplicated enumeration', () => {
  fc.assert(
    fc.property(multisets, (start) => {
      const values = start.toSorted((left, right) => left - right)
      const visited: number[][] = []

      do {
        visited.push([...values])
      } while (nextPermutation(values))

      expect(visited).toEqual(sortedArrangements(start))
      expect(BigInt(visited.length)).toBe(distinctArrangements(start))
      expect(values).toEqual(visited[0])
    }),
    options,
  )
})

it('moves any arrangement to the next one in the enumeration, or wraps to the first', () => {
  fc.assert(
    fc.property(multisets, fc.nat(), (start, pick) => {
      const order = sortedArrangements(start)
      const position = pick % order.length
      const values = [...order[position]]
      const wraps = position === order.length - 1

      expect(nextPermutation(values)).toBe(!wraps)
      expect(values).toEqual(order[wraps ? 0 : position + 1])
    }),
    options,
  )
})

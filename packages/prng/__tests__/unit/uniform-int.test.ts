import { fc, test } from '@fast-check/vitest'
import { splitmix32, uniformInt } from 'src'

function sequencesMatch(seed: number, upperExclusive: number, count: number): boolean {
  const left = splitmix32(seed)
  const right = splitmix32(seed)

  for (let index = 0; index < count; index += 1) {
    if (uniformInt(left, upperExclusive) !== uniformInt(right, upperExclusive)) {
      return false
    }
  }

  return true
}

describe('uniformInt', () => {
  test.prop([fc.integer(), fc.integer({ min: 1, max: 0x1_0000_0000 })])(
    'returns integers inside the requested range',
    (seed, upperExclusive) => {
      const random = splitmix32(seed)

      return Array.from({ length: 64 }, () => uniformInt(random, upperExclusive)).every(
        (value) => Number.isInteger(value) && value >= 0 && value < upperExclusive,
      )
    },
  )

  test.prop([fc.integer(), fc.integer({ min: 1, max: 0x1_0000_0000 })])(
    'replays the same sequence for a seeded source',
    (seed, upperExclusive) => sequencesMatch(seed, upperExclusive, 32),
  )

  it('rejects the incomplete high end before taking the remainder', () => {
    const values = [(0x1_0000_0000 - 1) / 0x1_0000_0000, 2 / 0x1_0000_0000]
    let calls = 0
    const random = (): number => {
      const value = values[calls]
      calls += 1
      return value
    }

    expect(uniformInt(random, 3)).toBe(2)
    expect(calls).toBe(2)
  })

  it.each([
    [0, 1, 0],
    [(0x1_0000_0000 - 1) / 0x1_0000_0000, 0x1_0000_0000, 0xffff_ffff],
  ])('maps boundary draw %s with upper bound %s to %s', (draw, upperExclusive, expected) => {
    expect(uniformInt(() => draw, upperExclusive)).toBe(expected)
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 0x1_0000_0001])(
    'rejects invalid upper bound %s',
    (upperExclusive) => {
      expect(() => uniformInt(() => 0, upperExclusive)).toThrow(
        new RangeError('upperExclusive must be an integer between 1 and 2^32'),
      )
    },
  )

  it.each([-Number.EPSILON, 1, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY])(
    'rejects invalid source value %s',
    (value) => {
      expect(() => uniformInt(() => value, 2)).toThrow(
        new RangeError('random source must return a finite number in [0, 1)'),
      )
    },
  )

  it('validates every consumed source value', () => {
    const values = [(0x1_0000_0000 - 1) / 0x1_0000_0000, 1]
    let calls = 0

    expect(() => uniformInt(() => values[calls++] ?? 0, 3)).toThrow(
      new RangeError('random source must return a finite number in [0, 1)'),
    )
  })
})

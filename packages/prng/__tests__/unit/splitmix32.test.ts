import { fc, test } from '@fast-check/vitest'
import { splitmix32 } from 'src'

const draw = (random: () => number, count = 32): number[] => Array.from({ length: count }, random)

const sequencesMatch = (left: () => number, right: () => number, count = 32): boolean => {
  for (let index = 0; index < count; index += 1) {
    if (left() !== right()) {
      return false
    }
  }

  return true
}

describe('splitmix32', () => {
  it('matches the established sequence for seed 42', () => {
    const random = splitmix32(42)

    expect(Array.from({ length: 5 }, random)).toEqual([
      0.12848330102860928, 0.03353364090435207, 0.07509804493747652, 0.7065966189838946, 0.21141720796003938,
    ])
  })

  test.prop([fc.integer()])('replays the same sequence for any seed', (seed) => {
    return sequencesMatch(splitmix32(seed), splitmix32(seed))
  })

  test.prop([fc.integer()])('returns values in [0, 1) for any 32-bit seed', (seed) => {
    return draw(splitmix32(seed), 64).every((value) => value >= 0 && value < 1)
  })

  test.prop([fc.double()])('coerces any number to a signed 32-bit seed', (seed) => {
    return sequencesMatch(splitmix32(seed), splitmix32(seed | 0))
  })

  test.prop([fc.integer(), fc.integer({ min: -1_000_000, max: 1_000_000 })])(
    'treats seeds as equivalent modulo 2^32',
    (seed, multiple) => {
      const equivalentSeed = seed + multiple * 0x1_0000_0000

      return sequencesMatch(splitmix32(equivalentSeed), splitmix32(seed))
    },
  )
})

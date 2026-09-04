import fc from 'fast-check'
import { splitmix32 } from 'src'
import { test } from 'vitest'
import { type ReferenceSplitmix32, referenceSplitmix32 } from './helpers/model'

const draw = (random: () => number, count = 32): number[] => Array.from({ length: count }, random)

const sequencesMatch = (left: () => number, right: () => number, count = 32): boolean => {
  for (let index = 0; index < count; index += 1) {
    if (left() !== right()) {
      return false
    }
  }

  return true
}

type Model = ReferenceSplitmix32
type Real = () => number

const drawCommand = (count: number): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    for (let index = 0; index < count; index += 1) {
      if (real() !== model.next()) {
        throw new Error('splitmix32 diverged from the reference model on a draw')
      }
    }
  },
  toString: () => `draw x${count}`,
})

// Advancing both without observing the output checks that the Weyl state moves
// in step even across draws a caller discards, which a compare-every-value
// sequence would never separate from the output mixing.
const skipCommand = (count: number): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    for (let index = 0; index < count; index += 1) {
      real()
      model.next()
    }
  },
  toString: () => `skip x${count}`,
})

const commandsArb = fc.commands<Model, Real>(
  [fc.integer({ min: 1, max: 8 }).map(drawCommand), fc.integer({ min: 1, max: 8 }).map(skipCommand)],
  { size: '+1' },
)

describe('splitmix32', () => {
  it('matches the established sequence for seed 42', () => {
    const random = splitmix32(42)

    expect(Array.from({ length: 5 }, random)).toEqual([
      0.12848330102860928, 0.03353364090435207, 0.07509804493747652, 0.7065966189838946, 0.21141720796003938,
    ])
  })

  test('replays the same sequence for any seed', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        return sequencesMatch(splitmix32(seed), splitmix32(seed))
      }),
    )
  })

  test('returns values in [0, 1) for any 32-bit seed', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        return draw(splitmix32(seed), 64).every((value) => value >= 0 && value < 1)
      }),
    )
  })

  test('coerces any number to a signed 32-bit seed', () => {
    fc.assert(
      fc.property(fc.double(), (seed) => {
        return sequencesMatch(splitmix32(seed), splitmix32(seed | 0))
      }),
    )
  })

  test('treats seeds as equivalent modulo 2^32', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: -1_000_000, max: 1_000_000 }), (seed, multiple) => {
        const equivalentSeed = seed + multiple * 0x1_0000_0000

        return sequencesMatch(splitmix32(equivalentSeed), splitmix32(seed))
      }),
    )
  })

  test('agrees with the reference model over a long run', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const real = splitmix32(seed)
        const model = referenceSplitmix32(seed)

        return Array.from({ length: 256 }, () => real() === model.next()).every(Boolean)
      }),
    )
  })

  test('follows the reference model across generated operation sequences', () => {
    fc.assert(
      fc.property(fc.double(), commandsArb, (seed, commands) => {
        fc.modelRun(() => ({ model: referenceSplitmix32(seed), real: splitmix32(seed) }), commands)
      }),
    )
  })
})

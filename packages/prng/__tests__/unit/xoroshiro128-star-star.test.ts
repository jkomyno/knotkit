import fc from 'fast-check'
import { PrngInvalidInputError, xoroshiro128StarStar } from 'src'
import type { Xoroshiro128StarStar, Xoroshiro128StarStarState } from 'src'
import { test } from 'vitest'
import { type ReferenceXoroshiro128StarStar, referenceXoroshiro128StarStar } from './helpers/model'

const UINT64_MAX = (1n << 64n) - 1n
const UINT64_MODULUS = 1n << 64n

const stateWord = fc.bigInt({ min: -UINT64_MAX, max: UINT64_MAX * 2n })
const validState = fc
  .tuple(stateWord, stateWord)
  .filter(([state0, state1]) => BigInt.asUintN(64, state0) !== 0n || BigInt.asUintN(64, state1) !== 0n)

function sequencesMatch(leftState: readonly [bigint, bigint], rightState: readonly [bigint, bigint]): boolean {
  const left = xoroshiro128StarStar(leftState)
  const right = xoroshiro128StarStar(rightState)

  for (let index = 0; index < 32; index += 1) {
    if (left.next() !== right.next()) {
      return false
    }
  }

  return true
}

type Model = ReferenceXoroshiro128StarStar
type Real = Xoroshiro128StarStar

const drawCommand = (count: number): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    for (let index = 0; index < count; index += 1) {
      if (real.next() !== model.next()) {
        throw new Error('xoroshiro128** diverged from the reference model on next()')
      }
    }
  },
  toString: () => `next() x${count}`,
})

// Each jump is followed by two draws because next() derives its result from
// state0 alone, so a single draw would leave state1 unverified.
const jumpCommand = (long: boolean): fc.Command<Model, Real> => ({
  check: () => true,
  run: (model, real) => {
    if (long) {
      real.longJump()
      model.longJump()
    } else {
      real.jump()
      model.jump()
    }

    if (real.next() !== model.next() || real.next() !== model.next()) {
      throw new Error(`xoroshiro128** diverged from the reference model after ${long ? 'longJump()' : 'jump()'}`)
    }
  },
  toString: () => (long ? 'longJump()' : 'jump()'),
})

const commandsArb = fc.commands<Model, Real>(
  [fc.integer({ min: 1, max: 8 }).map(drawCommand), fc.constant(jumpCommand(false)), fc.constant(jumpCommand(true))],
  { size: '+1' },
)

describe('xoroshiro128StarStar', () => {
  it('matches the reference sequence for state [1, 2]', () => {
    const random = xoroshiro128StarStar([1n, 2n])

    expect(Array.from({ length: 8 }, () => random.next())).toEqual([
      0x0000000000001680n,
      0x00000016c3804380n,
      0x86b5b3ad00004380n,
      0x800044a4cd1497b2n,
      0x73fe9d66c77d08f6n,
      0xd9d20b3ad5023ef0n,
      0x7635a9c622f5bc0en,
      0xe62f03ff6c9d1b39n,
    ])
  })

  it('matches the reference jump from state [1, 2]', () => {
    const random = xoroshiro128StarStar([1n, 2n])

    random.jump()

    expect([random.next(), random.next()]).toEqual([0x2232b5a1a6bd6889n, 0xa105683719162daen])
  })

  it('matches the reference long jump from state [1, 2]', () => {
    const random = xoroshiro128StarStar([1n, 2n])

    random.longJump()

    expect([random.next(), random.next()]).toEqual([0x100714ad00ea19d8n, 0x54173fc144bd5c92n])
  })

  it('matches the reference for composed jumps from state [1, 2]', () => {
    const jumpTwice = xoroshiro128StarStar([1n, 2n])

    jumpTwice.jump()
    jumpTwice.jump()

    expect([jumpTwice.next(), jumpTwice.next()]).toEqual([0xd5609b7472123411n, 0x3f5f3a4002617573n])

    const jumpThenLongJump = xoroshiro128StarStar([1n, 2n])

    jumpThenLongJump.jump()
    jumpThenLongJump.longJump()

    expect([jumpThenLongJump.next(), jumpThenLongJump.next()]).toEqual([0x35b83c22b5344280n, 0x08112256e12685d8n])
  })

  it('rejects the all-zero state after reducing each word modulo 2^64', () => {
    expect(() => xoroshiro128StarStar([UINT64_MODULUS, -UINT64_MODULUS])).toThrow(
      expect.objectContaining({
        packageName: '@knotkit/prng',
        _tag: 'InvalidInputError',
        code: 'INVALID_STATE',
      }),
    )
    expect(() => xoroshiro128StarStar([0n, 0n])).toThrow(PrngInvalidInputError)
  })

  it.each([{ state: [] }, { state: [1n] }, { state: [1n, 2n, 3n] }, { state: [1, 2] }])(
    'rejects malformed runtime state %#',
    ({ state }) => {
      expect(() => xoroshiro128StarStar(state as unknown as Xoroshiro128StarStarState)).toThrow(
        expect.objectContaining({ code: 'INVALID_STATE' }),
      )
    },
  )

  test('replays the same sequence for any nonzero state', () => {
    fc.assert(
      fc.property(validState, (state) => {
        return sequencesMatch(state, state)
      }),
    )
  })

  test('returns unsigned 64-bit values', () => {
    fc.assert(
      fc.property(validState, (state) => {
        const random = xoroshiro128StarStar(state)

        return Array.from({ length: 32 }, () => random.next()).every((value) => value >= 0n && value <= UINT64_MAX)
      }),
    )
  })

  test('reduces both state words modulo 2^64', () => {
    fc.assert(
      fc.property(validState, fc.bigInt(), fc.bigInt(), (state, firstMultiple, secondMultiple) => {
        const equivalentState = [
          state[0] + firstMultiple * UINT64_MODULUS,
          state[1] + secondMultiple * UINT64_MODULUS,
        ] as const

        return sequencesMatch(state, equivalentState)
      }),
    )
  })

  test('agrees with the reference model over a long run', () => {
    fc.assert(
      fc.property(validState, (state) => {
        const real = xoroshiro128StarStar(state)
        const model = referenceXoroshiro128StarStar(state[0], state[1])

        return Array.from({ length: 256 }, () => real.next() === model.next()).every(Boolean)
      }),
    )
  })

  // The BigInt reference model over growing command sequences is the slowest
  // property in the tree: under a fully parallel workspace run on a two-core CI
  // runner it has taken over 11s, past the 5s default. Keep the coverage and
  // budget the time it actually needs.
  test('follows the reference model across generated operation sequences', () => {
    fc.assert(
      fc.property(validState, commandsArb, (state, commands) => {
        fc.modelRun(
          () => ({
            model: referenceXoroshiro128StarStar(state[0], state[1]),
            real: xoroshiro128StarStar(state),
          }),
          commands,
        )
      }),
    )
  }, 30_000)
})

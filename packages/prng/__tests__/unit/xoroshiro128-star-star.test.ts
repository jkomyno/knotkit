import { fc, test } from '@fast-check/vitest'
import { PrngInvalidInputError, xoroshiro128StarStar } from 'src'
import type { Xoroshiro128StarStarState } from 'src'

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

  test.prop([validState])('replays the same sequence for any nonzero state', (state) => {
    return sequencesMatch(state, state)
  })

  test.prop([validState])('returns unsigned 64-bit values', (state) => {
    const random = xoroshiro128StarStar(state)

    return Array.from({ length: 32 }, () => random.next()).every((value) => value >= 0n && value <= UINT64_MAX)
  })

  test.prop([validState, fc.bigInt(), fc.bigInt()])(
    'reduces both state words modulo 2^64',
    (state, firstMultiple, secondMultiple) => {
      const equivalentState = [
        state[0] + firstMultiple * UINT64_MODULUS,
        state[1] + secondMultiple * UINT64_MODULUS,
      ] as const

      return sequencesMatch(state, equivalentState)
    },
  )
})

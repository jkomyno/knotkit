import { PrngInvalidInputError } from './errors'

const UINT64_BITS = 64
const UINT64_BITS_BIGINT = BigInt(UINT64_BITS)
const INVALID_STATE_SHAPE_MESSAGE = 'xoroshiro128** state must contain two bigint words'

// Transition parameters, named `a`, `b`, and `c` in the reference implementation,
// and the three `**` scrambler constants. These six values are the generator's
// identity: a single wrong digit still emits random-looking output, so they are
// named here rather than inlined, matching how JUMP and LONG_JUMP are treated.
const TRANSITION_ROTATE_A = 24n
const TRANSITION_SHIFT_B = 16n
const TRANSITION_ROTATE_C = 37n
const SCRAMBLE_MULTIPLIER = 5n
const SCRAMBLE_ROTATE = 7n
const SCRAMBLE_FINAL_MULTIPLIER = 9n

const JUMP = [0xdf900294d8f554a5n, 0x170865df4b3201fcn] as const
const LONG_JUMP = [0xd2a98b26625eee7bn, 0xdddf9b1090aa7ac1n] as const

/** The two 64-bit words that initialize xoroshiro128**. */
export type Xoroshiro128StarStarState = readonly [state0: bigint, state1: bigint]

/** A stateful xoroshiro128** generator and its fixed-distance jump operations. */
export interface Xoroshiro128StarStar {
  /** Serializable identifier for this generator implementation. */
  readonly kind: 'xoroshiro128-star-star'

  /** Advance the state once and return an unsigned 64-bit value. */
  readonly next: () => bigint

  /** Advance the state by 2^64 calls to {@link Xoroshiro128StarStar.next}. */
  readonly jump: () => void

  /** Advance the state by 2^96 calls to {@link Xoroshiro128StarStar.next}. */
  readonly longJump: () => void
}

function toUint64(value: bigint): bigint {
  return BigInt.asUintN(UINT64_BITS, value)
}

function rotateLeft(value: bigint, distance: bigint): bigint {
  return toUint64((value << distance) | (value >> (UINT64_BITS_BIGINT - distance)))
}

function normalizeState(initialState: Xoroshiro128StarStarState): [bigint, bigint] {
  if (!Array.isArray(initialState) || initialState.length !== 2) {
    throw new PrngInvalidInputError('INVALID_STATE', INVALID_STATE_SHAPE_MESSAGE)
  }

  // Read each slot once. A second read could observe a different value from an
  // accessor property and let a bare SyntaxError escape from the conversion.
  const word0 = initialState[0]
  const word1 = initialState[1]

  if (typeof word0 !== 'bigint' || typeof word1 !== 'bigint') {
    throw new PrngInvalidInputError('INVALID_STATE', INVALID_STATE_SHAPE_MESSAGE)
  }

  const state0 = toUint64(word0)
  const state1 = toUint64(word1)

  if (state0 === 0n && state1 === 0n) {
    throw new PrngInvalidInputError('INVALID_STATE', 'xoroshiro128** state must not be all zero')
  }

  return [state0, state1]
}

/**
 * Create a xoroshiro128** 1.0 pseudorandom number generator.
 *
 * The two input words are reduced modulo 2^64. They must not both reduce to
 * zero because the all-zero state is fixed and would only emit zeroes. Each
 * call to `next()` runs in constant time, mutates the private 128-bit state,
 * and returns the same unsigned 64-bit value as the reference C implementation.
 *
 * `jump()` advances by 2^64 outputs and `longJump()` advances by 2^96 outputs.
 * Both run in constant space and a fixed 128 state transitions.
 *
 * This generator is not cryptographically secure. Use `crypto.getRandomValues()`
 * when unpredictability matters.
 *
 * @param initialState - Two integers representing the initial 64-bit state words.
 * @returns A generator with private state and fixed-distance jump operations.
 * @throws {PrngInvalidInputError} With code `INVALID_STATE` when the state does
 * not contain two bigints or both words reduce to zero modulo 2^64.
 */
export function xoroshiro128StarStar(initialState: Xoroshiro128StarStarState): Xoroshiro128StarStar {
  let [state0, state1] = normalizeState(initialState)

  function next(): bigint {
    const previousState0 = state0
    const previousState1 = state1
    const result = toUint64(
      rotateLeft(toUint64(previousState0 * SCRAMBLE_MULTIPLIER), SCRAMBLE_ROTATE) * SCRAMBLE_FINAL_MULTIPLIER,
    )
    const mixedState1 = previousState1 ^ previousState0

    state0 = toUint64(
      rotateLeft(previousState0, TRANSITION_ROTATE_A) ^ mixedState1 ^ (mixedState1 << TRANSITION_SHIFT_B),
    )
    state1 = rotateLeft(mixedState1, TRANSITION_ROTATE_C)

    return result
  }

  function applyJump(polynomial: readonly bigint[]): void {
    let nextState0 = 0n
    let nextState1 = 0n

    for (const word of polynomial) {
      for (let bit = 0n; bit < UINT64_BITS_BIGINT; bit += 1n) {
        if ((word & (1n << bit)) !== 0n) {
          nextState0 ^= state0
          nextState1 ^= state1
        }

        next()
      }
    }

    state0 = nextState0
    state1 = nextState1
  }

  return {
    kind: 'xoroshiro128-star-star',
    next,
    jump(): void {
      applyJump(JUMP)
    },
    longJump(): void {
      applyJump(LONG_JUMP)
    },
  }
}

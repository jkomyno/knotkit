/**
 * Reference implementation of SplitMix32, used as an oracle for the property
 * tests.
 *
 * This transcribes the same mixing steps as the implementation under test, but
 * evaluates them in exact `bigint` arithmetic reduced with `BigInt.asUintN`
 * rather than through `Math.imul` and the 32-bit bitwise operators. Those
 * operators exist precisely because a double cannot hold an exact 32-bit
 * product, so an oracle that reused them would agree with an implementation
 * that lost precision or picked the wrong shift width. Reducing exact integers
 * instead makes the mod-2^32 semantics the thing being checked rather than the
 * thing being assumed.
 */
export interface ReferenceSplitmix32 {
  /** Advance the state once and return a value in `[0, 1)`. */
  next(): number
}

const UINT32_RANGE = 0x1_0000_0000

const toUint32 = (value: bigint): bigint => BigInt.asUintN(32, value)

/** Create a {@link ReferenceSplitmix32} from a seed, coerced the way `ToInt32` coerces it. */
export function referenceSplitmix32(seed: number): ReferenceSplitmix32 {
  // ToInt32 truncates toward zero and reduces modulo 2^32, and maps every
  // non-finite input to zero.
  let state = Number.isFinite(seed) ? toUint32(BigInt(Math.trunc(seed))) : 0n

  const next = (): number => {
    state = toUint32(state + 0x9e3779b9n)

    let value = toUint32(state ^ (state >> 16n))
    value = toUint32(value * 0x21f0aaadn)
    value = toUint32(value ^ (value >> 15n))
    value = toUint32(value * 0x735a2d97n)
    value = toUint32(value ^ (value >> 15n))

    return Number(value) / UINT32_RANGE
  }

  return { next }
}

/**
 * Reference implementation of xoroshiro128** 1.0, used as an oracle for the
 * property tests.
 *
 * This is an independent transcription of Blackman and Vigna's public-domain C
 * reference. It keeps its state in a `BigUint64Array` and relies on the typed
 * array's own store semantics to wrap every intermediate value modulo 2^64,
 * rather than on the `BigInt.asUintN` calls the implementation under test uses.
 * Sharing the transcription would make the oracle agree with a wrongly-masked
 * implementation, which is the one failure this kernel cannot detect from its
 * output: a mis-wrapped xoroshiro still emits random-looking numbers.
 */
export interface ReferenceXoroshiro128StarStar {
  /** Advance the state once and return an unsigned 64-bit value. */
  next(): bigint
  /** Advance the state by 2^64 calls to {@link ReferenceXoroshiro128StarStar.next}. */
  jump(): void
  /** Advance the state by 2^96 calls to {@link ReferenceXoroshiro128StarStar.next}. */
  longJump(): void
  /** The current state words, for assertions the real generator cannot serve. */
  state(): [bigint, bigint]
}

const JUMP = [0xdf900294d8f554a5n, 0x170865df4b3201fcn] as const
const LONG_JUMP = [0xd2a98b26625eee7bn, 0xdddf9b1090aa7ac1n] as const

/** Create a {@link ReferenceXoroshiro128StarStar} from two state words. */
export function referenceXoroshiro128StarStar(state0: bigint, state1: bigint): ReferenceXoroshiro128StarStar {
  const state = new BigUint64Array(2)
  const scratch = new BigUint64Array(1)

  state[0] = state0
  state[1] = state1

  // Storing into a BigUint64Array truncates to 64 bits, so the typed array is
  // the only place wrapping happens here.
  const wrap = (value: bigint): bigint => {
    scratch[0] = value
    return scratch[0]
  }

  const rotateLeft = (value: bigint, distance: bigint): bigint =>
    wrap(wrap(value << distance) | (value >> (64n - distance)))

  const next = (): bigint => {
    const s0 = state[0]
    const s1 = state[1]
    const result = wrap(rotateLeft(wrap(s0 * 5n), 7n) * 9n)
    const mixed = wrap(s1 ^ s0)

    state[0] = rotateLeft(s0, 24n) ^ mixed ^ wrap(mixed << 16n)
    state[1] = rotateLeft(mixed, 37n)

    return result
  }

  const applyJump = (polynomial: readonly bigint[]): void => {
    let jumped0 = 0n
    let jumped1 = 0n

    for (const word of polynomial) {
      for (let bit = 0n; bit < 64n; bit += 1n) {
        if ((word & (1n << bit)) !== 0n) {
          jumped0 ^= state[0]
          jumped1 ^= state[1]
        }

        next()
      }
    }

    state[0] = jumped0
    state[1] = jumped1
  }

  return {
    next,
    jump: () => applyJump(JUMP),
    longJump: () => applyJump(LONG_JUMP),
    state: () => [state[0], state[1]],
  }
}

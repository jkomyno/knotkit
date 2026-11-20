export interface ReferenceSplitmix32 {
  next(): number
}

const UINT32_RANGE = 0x1_0000_0000

const toUint32 = (value: bigint): bigint => BigInt.asUintN(32, value)

export function referenceSplitmix32(seed: number): ReferenceSplitmix32 {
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

// Blackman and Vigna, xoroshiro128** 1.0 reference C code.
export interface ReferenceXoroshiro128StarStar {
  next(): bigint
  jump(): void
  longJump(): void
  state(): [bigint, bigint]
}

const JUMP = [0xdf900294d8f554a5n, 0x170865df4b3201fcn] as const
const LONG_JUMP = [0xd2a98b26625eee7bn, 0xdddf9b1090aa7ac1n] as const

export function referenceXoroshiro128StarStar(state0: bigint, state1: bigint): ReferenceXoroshiro128StarStar {
  const state = new BigUint64Array(2)
  const scratch = new BigUint64Array(1)

  state[0] = state0
  state[1] = state1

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

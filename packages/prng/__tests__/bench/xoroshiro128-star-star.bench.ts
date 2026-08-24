import { bench, describe } from 'vitest'
import { xoroshiro128StarStar } from 'src'
import type { Xoroshiro128StarStar } from 'src'

const INITIAL_STATE = [1n, 2n] as const
const CREATION_BATCH_SIZE = 10_000
const DRAW_BATCH_SIZE = 100_000
const benchmarkSink = new BigUint64Array(1)

// Fixed sample counts keep Tinybench's retained timing arrays bounded for
// operations that complete in sub-microsecond time. The batch sizes match
// splitmix32.bench.ts so the reported per-sample mean stays directly
// comparable, but a bigint draw costs roughly ten times a Number draw, so the
// sample count is reduced to keep the suite in the same runtime envelope.
const benchOptions = {
  iterations: 250,
  time: 0,
  warmupIterations: 25,
  warmupTime: 0,
} as const

function createAndDrawGenerators(count: number): bigint {
  let checksum = 0n

  for (let index = 0; index < count; index += 1) {
    const random = xoroshiro128StarStar([BigInt(index) + 1n, INITIAL_STATE[1]])
    checksum ^= random.next()
  }

  return checksum
}

function drawBatch(random: Xoroshiro128StarStar, count: number): bigint {
  let checksum = 0n

  for (let index = 0; index < count; index += 1) {
    checksum ^= random.next()
  }

  return checksum
}

describe('xoroshiro128StarStar', () => {
  describe(`create ${CREATION_BATCH_SIZE.toLocaleString()} generators and draw their first values`, () => {
    bench(
      'xoroshiro128StarStar',
      () => {
        benchmarkSink[0] = createAndDrawGenerators(CREATION_BATCH_SIZE)
      },
      benchOptions,
    )
  })

  describe(`draw ${DRAW_BATCH_SIZE.toLocaleString()} values from one generator`, () => {
    const random = xoroshiro128StarStar(INITIAL_STATE)

    bench(
      'xoroshiro128StarStar',
      () => {
        benchmarkSink[0] = drawBatch(random, DRAW_BATCH_SIZE)
      },
      benchOptions,
    )
  })
})

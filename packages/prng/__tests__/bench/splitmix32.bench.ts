import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { splitmix32 } from '../../src'

const benchmark = benchmarkTest(test)

const SEED = 42
const CREATION_BATCH_SIZE = 10_000
const DRAW_BATCH_SIZE = 100_000
const sink = benchmarkSink()

const benchOptions = {
  iterations: 1_000,
  time: 0,
  warmupIterations: 100,
  warmupTime: 0,
} as const

function createAndDrawGenerators(count: number): number {
  let checksum = 0

  for (let index = 0; index < count; index += 1) {
    checksum += splitmix32(SEED + index)()
  }

  return checksum
}

function drawBatch(random: () => number, count: number): number {
  let checksum = 0

  for (let index = 0; index < count; index += 1) {
    checksum += random()
  }

  return checksum
}

describe('splitmix32', () => {
  benchmark(
    `create ${CREATION_BATCH_SIZE.toLocaleString()} generators and draw their first values`,
    async ({ bench }) => {
      await bench('splitmix32', () => {
        sink[0] = createAndDrawGenerators(CREATION_BATCH_SIZE)
      }).run(benchOptions)
    },
  )

  benchmark(`draw ${DRAW_BATCH_SIZE.toLocaleString()} values from an existing source`, async ({ bench }) => {
    const random = splitmix32(SEED)

    await bench.compare(
      bench('splitmix32', () => {
        sink[0] = drawBatch(random, DRAW_BATCH_SIZE)
      }),
      bench('Math.random (unseeded)', () => {
        sink[0] = drawBatch(Math.random, DRAW_BATCH_SIZE)
      }),
      benchOptions,
    )
  })
})

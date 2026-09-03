import { splitmix32 } from '@knotkit/prng'
import { describe, test } from 'vitest'
import {
  reservoirSampler,
  sampleConstrainedPair,
  sampleIndices,
  samplePair,
  shuffled,
  weightedChoice,
  weightedSample,
  weightedSampleFromLogWeights,
} from 'src'
import { BENCH_OPTIONS, benchmarkSink, POPULATIONS, SEED, values, weights } from './bench-support'

/**
 * The "sort by a random key" shuffle every codebase reaches for first. It is
 * the honest baseline for `shuffled`: same result shape, O(n log n) instead of
 * O(n), and one draw per element either way.
 */
function sortByRandomKey<T>(random: () => number, source: readonly T[]): readonly T[] {
  return source
    .map((value) => ({ key: random(), value }))
    .toSorted((left, right) => left.key - right.key)
    .map(({ value }) => value)
}

for (const { size, options } of POPULATIONS) {
  const label = size.toLocaleString()
  const payload = values(size)
  const sampleSize = Math.max(1, Math.floor(size / 100))
  const positiveWeights = weights(size)
  const logWeights = positiveWeights.map(Math.log)

  describe(`shuffled (N = ${label})`, () => {
    const random = splitmix32(SEED)

    test('Fisher-Yates and sort-by-random-key', async ({ bench }) => {
      await bench.compare(
        bench('shuffled (Fisher-Yates)', () => {
          benchmarkSink[0] = shuffled(random, payload).length
        }),
        bench('sort-by-random-key baseline', () => {
          benchmarkSink[0] = sortByRandomKey(random, payload).length
        }),
        options,
      )
    })
  })

  describe(`sampleIndices (N = ${label}, k = ${sampleSize.toLocaleString()})`, () => {
    const random = splitmix32(SEED)

    test('Floyd and shuffle-and-take', async ({ bench }) => {
      await bench.compare(
        bench('sampleIndices (Floyd)', () => {
          benchmarkSink[0] = sampleIndices(random, size, sampleSize).length
        }),
        bench('shuffle-and-take baseline', () => {
          benchmarkSink[0] = shuffled(random, payload).slice(0, sampleSize).length
        }),
        options,
      )
    })
  })

  describe(`weightedChoice (N = ${label}, one index per call)`, () => {
    const random = splitmix32(SEED)

    test('weightedChoice', async ({ bench }) => {
      await bench('weightedChoice', () => {
        benchmarkSink[0] = weightedChoice(random, positiveWeights)
      }).run(options)
    })
  })

  describe(`weighted sampling without replacement (N = ${label}, k = ${sampleSize.toLocaleString()})`, () => {
    const random = splitmix32(SEED)

    test('linear weights and log-weights', async ({ bench }) => {
      await bench.compare(
        bench('weightedSample (weights)', () => {
          benchmarkSink[0] = weightedSample(random, positiveWeights, sampleSize).length
        }),
        bench('weightedSampleFromLogWeights (log-weights)', () => {
          benchmarkSink[0] = weightedSampleFromLogWeights(random, logWeights, sampleSize).length
        }),
        options,
      )
    })
  })

  describe(`reservoirSampler over a ${label}-value stream`, () => {
    test('capacity 16 and 1,024', async ({ bench }) => {
      const capacities = [16, 1_024].map((capacity) =>
        bench(`capacity ${capacity.toLocaleString()}`, () => {
          const random = splitmix32(SEED)
          const sampler = reservoirSampler<number>(random, capacity)
          sampler.addAll(payload)
          benchmarkSink[0] = sampler.snapshot().length
        }),
      )

      await bench.compare(...capacities, options)
    })
  })
}

{
  const DRAW_COUNT = 10_000
  const RANGE = 1_000

  describe(`pair sampling, ${DRAW_COUNT.toLocaleString()} draws over a ${RANGE.toLocaleString()}-wide range`, () => {
    const constrainedOptions = {
      lowerBound: 0,
      upperExclusive: RANGE,
      minimumGap: 2,
      maximumGap: 64,
    } as const

    test('unconstrained and constrained gaps', async ({ bench }) => {
      await bench.compare(
        bench('samplePair (unconstrained)', () => {
          const random = splitmix32(SEED)
          let checksum = 0

          for (let index = 0; index < DRAW_COUNT; index += 1) {
            const [left, right] = samplePair(random, 0, RANGE)
            checksum += right - left
          }

          benchmarkSink[0] = checksum
        }),
        bench('sampleConstrainedPair (gap 2..64)', () => {
          const random = splitmix32(SEED)
          let checksum = 0

          for (let index = 0; index < DRAW_COUNT; index += 1) {
            const [left, right] = sampleConstrainedPair(random, constrainedOptions)
            checksum += right - left
          }

          benchmarkSink[0] = checksum
        }),
        BENCH_OPTIONS,
      )
    })
  })
}

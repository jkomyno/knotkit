import { logNormalDistribution } from 'knotkit/distribution'
import { mannWhitneyUTest } from 'knotkit/hypothesis-test'
import { splitmix32 } from 'knotkit/prng'

// Page load times in milliseconds, before and after a change, drawn from two seeded right-skewed models.
const before = logNormalDistribution({ logMean: Math.log(400), logStandardDeviation: 0.5 })
const after = logNormalDistribution({ logMean: Math.log(380), logStandardDeviation: 0.5 })
const beforeRandom = splitmix32(1)
const afterRandom = splitmix32(2)

const beforeSamples = Array.from({ length: 5_000 }, () => before.draw(beforeRandom))
const afterSamples = Array.from({ length: 5_000 }, () => after.draw(afterRandom))

const result = mannWhitneyUTest(beforeSamples, afterSamples)

const median = (samples: readonly number[]): number => {
  const sorted = samples.toSorted((left, right) => left - right)

  return (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2
}

beforeSamples.length // 5000
result.pValue < 0.001 // true, the samples differ
Math.round(median(beforeSamples)) // 397
Math.round(median(afterSamples)) // 379, the medians say by how much

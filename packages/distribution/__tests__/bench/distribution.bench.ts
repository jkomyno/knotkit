import { splitmix32 } from '@knotkit/prng'
import { benchmarkSink } from '@knotkit/testing'
import { test } from 'vitest'
import {
  Probability,
  binomialDistribution,
  geometricDistribution,
  hypergeometricDistribution,
  poissonDistribution,
} from 'src'

const sink = benchmarkSink()
const cases = [
  ['poissonDistribution.draw (mean = 9)', poissonDistribution({ mean: 9 })],
  ['poissonDistribution.draw (mean = 10)', poissonDistribution({ mean: 10 })],
  [
    'binomialDistribution.draw (trials = 100, successProbability = 0.09)',
    binomialDistribution({ trials: 100, successProbability: Probability.make(0.09) }),
  ],
  [
    'binomialDistribution.draw (trials = 100, successProbability = 0.1)',
    binomialDistribution({ trials: 100, successProbability: Probability.make(0.1) }),
  ],
  [
    'geometricDistribution.draw (successProbability = 0.25)',
    geometricDistribution({ successProbability: Probability.make(0.25) }),
  ],
  ...[9, 10, 90, 91].map(
    (sampleSize) =>
      [
        `hypergeometricDistribution.draw (populationSize = 100, successCount = 40, sampleSize = ${sampleSize})`,
        hypergeometricDistribution({ populationSize: 100, successCount: 40, sampleSize }),
      ] as const,
  ),
] as const

for (const [name, distribution] of cases) {
  test(`${name}`, async ({ bench }) => {
    const random = splitmix32(20261119)
    await bench(distribution.kind, () => {
      sink[0] = distribution.draw(random)
    }).run({ iterations: 10_000, time: 0, warmupIterations: 1_000, warmupTime: 0 })
  })
}

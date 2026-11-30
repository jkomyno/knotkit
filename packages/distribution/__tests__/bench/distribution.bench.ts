import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import {
  Probability,
  betaDistribution,
  fDistribution,
  binomialDistribution,
  gammaDistribution,
  geometricDistribution,
  hypergeometricDistribution,
  poissonDistribution,
  studentTDistribution,
} from '../../src'

const benchmark = benchmarkTest(test)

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
  ...[0.5, 1, 50].map(
    (shape) => [`gammaDistribution.draw (shape = ${shape}, rate = 1)`, gammaDistribution({ shape, rate: 1 })] as const,
  ),
  ['betaDistribution.draw (alpha = 0.5, beta = 0.5)', betaDistribution({ alpha: 0.5, beta: 0.5 })],
  ['betaDistribution.draw (alpha = 2, beta = 3)', betaDistribution({ alpha: 2, beta: 3 })],
  ['studentTDistribution.draw (degreesOfFreedom = 5)', studentTDistribution({ degreesOfFreedom: 5 })],
  [
    'fDistribution.draw (numeratorDegreesOfFreedom = 5, denominatorDegreesOfFreedom = 12)',
    fDistribution({ numeratorDegreesOfFreedom: 5, denominatorDegreesOfFreedom: 12 }),
  ],
] as const

for (const [name, distribution] of cases) {
  benchmark(`${name}`, async ({ bench }) => {
    const random = splitmix32(20261119)

    await bench(distribution.kind, () => {
      sink[0] = distribution.draw(random)
    }).run({ iterations: 10_000, time: 0, warmupIterations: 1_000, warmupTime: 0 })
  })
}

import {
  Probability,
  betaDistribution,
  binomialDistribution,
  chiSquaredDistribution,
  customContinuousDistribution,
  customDiscreteDistribution,
  exponentialDistribution,
  gammaDistribution,
  geometricDistribution,
  hypergeometricDistribution,
  logNormalDistribution,
  normalDistribution,
  poissonDistribution,
  probabilityTableDistribution,
  uniformDistribution,
} from 'knotkit/distribution'
import type { Demo, DemoResult, Figure, Series } from '../../scripts/demos/types'

const integers = (end: number): number[] => Array.from({ length: end + 1 }, (_, index) => index)
const grid = (start: number, end: number): number[] =>
  Array.from({ length: 101 }, (_, index) => start + ((end - start) * index) / 100)

function mass(
  label: string,
  x: readonly number[],
  distribution: { readonly probability: (value: number) => number },
  kind: 'bar' | 'scatter' = 'bar',
): Series {
  return { label, x, y: x.map(distribution.probability), kind }
}

function density(
  label: string,
  x: readonly number[],
  distribution: { readonly density: (value: number) => number },
): Series {
  return { label, x, y: x.map(distribution.density) }
}

function finiteDraws(): DemoResult {
  const binomial = binomialDistribution({ trials: 10, successProbability: Probability.make(0.3) })
  const hypergeometric = hypergeometricDistribution({ populationSize: 20, successCount: 6, sampleSize: 10 })
  const outcomes = integers(10)
  return {
    summary: [
      'Draw 10 times from a population containing 6 successes out of 20.',
      `Variance with replacement: ${binomial.variance.toFixed(2)}. Without replacement: ${hypergeometric.variance.toFixed(2)}.`,
      'Without replacement, the success count is more concentrated around 3.',
    ],
    figures: [
      {
        id: 'finite-draws',
        plots: [
          {
            title: 'Replacing each draw changes the spread',
            xLabel: 'Successes in 10 draws',
            yLabel: 'Probability mass',
            series: [
              mass('Binomial, with replacement', outcomes, binomial, 'scatter'),
              mass('Hypergeometric, without replacement', outcomes, hypergeometric, 'scatter'),
            ],
          },
        ],
      },
    ],
  }
}

function eventCounts(): Figure {
  return {
    id: 'event-counts',
    plots: [
      {
        title: 'Poisson count of calls in a minute',
        xLabel: 'Calls per minute',
        yLabel: 'Probability mass',
        series: [mass('Poisson, mean 3', integers(12), poissonDistribution({ mean: 3 }))],
      },
      {
        title: 'Geometric count of misses before the first hit',
        xLabel: 'Failures before success',
        yLabel: 'Probability mass',
        series: [
          mass(
            'Geometric, p = 0.25',
            integers(14),
            geometricDistribution({ successProbability: Probability.make(0.25) }),
          ),
        ],
      },
    ],
  }
}

function waitingTimes(): DemoResult {
  const exponential = exponentialDistribution({ rate: 1 })
  const gamma = gammaDistribution({ shape: 3, rate: 1 })
  const x = grid(0, 10)
  return {
    summary: [
      'At one arrival per minute, compare the time to the first and third arrival.',
      `Median first arrival: ${exponential.quantile(Probability.make(0.5)).toFixed(2)} min. Third: ${gamma.quantile(Probability.make(0.5)).toFixed(2)} min.`,
    ],
    figures: [
      {
        id: 'waiting-times',
        plots: [
          {
            title: 'Waiting for the first or third arrival',
            xLabel: 'Waiting time (minutes)',
            yLabel: 'Density (per minute)',
            series: [density('Exponential, rate 1', x, exponential), density('Gamma, shape 3 and rate 1', x, gamma)],
          },
        ],
      },
    ],
  }
}

function measurements(): Figure {
  const x = grid(-4, 6)
  return {
    id: 'measurement-models',
    plots: [
      {
        title: 'Symmetric errors and positive latencies',
        xLabel: 'Value',
        yLabel: 'Density (per unit)',
        series: [
          density('Normal, mean 0 and SD 1', x, normalDistribution({ mean: 0, standardDeviation: 1 })),
          density(
            'Log-normal, log mean 0 and log SD 0.5',
            x,
            logNormalDistribution({ logMean: 0, logStandardDeviation: 0.5 }),
          ),
        ],
      },
      {
        title: 'Chi-squared density for four squared normals',
        xLabel: 'Sum of squares',
        yLabel: 'Density (per unit)',
        series: [density('Chi-squared, 4 degrees', grid(0, 18), chiSquaredDistribution({ degreesOfFreedom: 4 }))],
      },
    ],
  }
}

function boundedValues(): Figure {
  const x = grid(0, 1)
  return {
    id: 'bounded-values',
    plots: [
      {
        title: 'Equal density on [0, 1] or a lower-value preference',
        xLabel: 'Value',
        yLabel: 'Density (per unit)',
        series: [
          density('Uniform, bounds 0 and 1', x, uniformDistribution({ lowerBound: 0, upperBound: 1 })),
          density('Beta, alpha 2 and beta 5', x, betaDistribution({ alpha: 2, beta: 5 })),
        ],
      },
    ],
  }
}

function customModels(): Figure {
  const payouts = [-2, 0, 5]
  const table = probabilityTableDistribution({ values: payouts, probabilities: [0.2, 0.5, 0.3].map(Probability.make) })
  const counts = [0.125, 0.25, 0.25, 0.25, 0.125]
  const discrete = customDiscreteDistribution({
    lowerBound: 0,
    upperBound: counts.length - 1,
    probability: (value) => counts[value],
  })
  const continuous = customContinuousDistribution({
    lowerBound: 0,
    upperBound: 1,
    density: (value) => 2 * value,
    cumulativeProbability: (value) => value ** 2,
  })
  return {
    id: 'custom-models',
    plots: [
      {
        title: 'Probability table for three known payouts',
        xLabel: 'Payout (units)',
        yLabel: 'Probability mass',
        series: [mass('Probability table', payouts, table)],
      },
      {
        title: 'Custom discrete model for five counts',
        xLabel: 'Count',
        yLabel: 'Probability mass',
        series: [mass('Custom discrete', integers(counts.length - 1), discrete)],
      },
      {
        title: 'Custom continuous model with triangular density',
        xLabel: 'Value',
        yLabel: 'Density (per unit)',
        series: [density('Custom continuous', grid(0, 1), continuous)],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Probability distributions',
  context: 'A probability distribution describes the outcomes you expect under a specific set of assumptions.',
  build: () => {
    const finite = finiteDraws()
    return {
      summary: finite.summary,
      figures: [
        ...finite.figures,
        eventCounts(),
        ...waitingTimes().figures,
        measurements(),
        boundedValues(),
        customModels(),
      ],
    }
  },
  choices: [
    { label: 'Compare waiting for the first and third arrival', build: waitingTimes },
    {
      label: 'Compare flat and skewed densities on [0, 1]',
      build: () => ({
        summary: ['Uniform density gives equal weight to equal-length intervals. Beta(2, 5) favors lower values.'],
        figures: [boundedValues()],
      }),
    },
  ],
}

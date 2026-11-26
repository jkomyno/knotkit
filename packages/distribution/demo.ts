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
  Array.from({ length: 401 }, (_, index) => start + ((end - start) * index) / 400)
const massTicks = (values: readonly number[]): { value: number; label: string }[] => {
  const top = Math.max(...values)
  const step = top > 0.3 ? 0.1 : 0.05
  const below = Array.from({ length: Math.ceil(top / step - 0.5) }, (_, index) => index * step)

  return [...below, top].map((value) => ({ value, label: String(Number(value.toFixed(3))) }))
}
const percent = (value: number): string => `${Math.round(100 * value)}%`
const signed = (value: number): string => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}`
const argmax = (values: readonly number[]): number => values.indexOf(Math.max(...values))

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
  const successCount = 6
  const hypergeometric = hypergeometricDistribution({ populationSize: 20, successCount, sampleSize: 10 })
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
            title: `Without replacement, variance falls from ${binomial.variance.toFixed(2)} to ${hypergeometric.variance.toFixed(2)} and no count exceeds ${successCount}`,
            xLabel: 'Successes in 10 draws',
            yLabel: 'Probability mass',
            xTicks: outcomes.map((value) => ({ value, label: String(value) })),
            yTicks: massTicks([...outcomes.map(binomial.probability), ...outcomes.map(hypergeometric.probability)]),
            notes: [
              {
                x: successCount,
                y: hypergeometric.probability(successCount),
                text: `only ${successCount} successes exist`,
                placement: 'left',
              },
            ],
            series: [
              mass(`With replacement, variance ${binomial.variance.toFixed(2)}`, outcomes, binomial, 'scatter'),
              mass(
                `Without replacement, variance ${hypergeometric.variance.toFixed(2)}`,
                outcomes,
                hypergeometric,
                'scatter',
              ),
            ],
          },
        ],
      },
    ],
  }
}

function eventCounts(): Figure {
  const poisson = poissonDistribution({ mean: 3 })
  const geometric = geometricDistribution({ successProbability: Probability.make(0.25) })
  const outcomes = integers(14)
  const poissonMass = outcomes.map(poisson.probability)
  const geometricMass = outcomes.map(geometric.probability)

  return {
    id: 'event-counts',
    plots: [
      {
        title: `Both average ${poisson.mean}, but the geometric peaks at ${argmax(geometricMass)} with ${Number((geometric.variance / poisson.variance).toFixed(1))}× the variance`,
        xLabel: 'Count: calls in a minute, or misses before the first hit',
        yLabel: 'Probability mass',
        xTicks: [0, 2, 4, 6, 8, 10, 12, 14].map((value) => ({ value, label: String(value) })),
        yTicks: massTicks([...poissonMass, ...geometricMass]),
        legend: false,
        series: [
          { label: 'Poisson calls', x: outcomes, y: poissonMass, kind: 'scatter' },
          { label: 'Geometric misses', x: outcomes, y: geometricMass, kind: 'scatter' },
        ],
        notes: [
          {
            x: 4,
            y: poisson.probability(4),
            text: `Poisson calls per minute, variance ${poisson.variance}`,
            placement: 'right',
          },
          {
            x: 0,
            y: geometric.probability(0),
            text: `geometric misses before a hit, variance ${geometric.variance}`,
            placement: 'right',
          },
        ],
      },
    ],
  }
}

function waitingTimes(): DemoResult {
  const exponential = exponentialDistribution({ rate: 1 })
  const gamma = gammaDistribution({ shape: 3, rate: 1 })
  const x = grid(0, 8)
  const firstMedian = exponential.quantile(Probability.make(0.5))
  const thirdMedian = gamma.quantile(Probability.make(0.5))

  return {
    summary: [
      'At one arrival per minute, compare the time to the first and third arrival.',
      `Median first arrival: ${firstMedian.toFixed(2)} min. Third: ${thirdMedian.toFixed(2)} min.`,
    ],
    figures: [
      {
        id: 'waiting-times',
        plots: [
          {
            title: `The median wait for the third arrival (${thirdMedian.toFixed(2)} min) is ${(thirdMedian / firstMedian).toFixed(1)}× the first (${firstMedian.toFixed(2)} min)`,
            xLabel: 'Waiting time (minutes)',
            yLabel: 'Probability the arrival has happened',
            yTicks: [
              { value: 0, label: '0' },
              { value: 0.5, label: 'median 0.5' },
              { value: 1, label: '1' },
            ],
            series: [
              { label: 'First arrival, exponential', x, y: x.map(exponential.cumulativeProbability) },
              { label: 'Third arrival, gamma shape 3', x, y: x.map(gamma.cumulativeProbability) },
            ],
            notes: [
              { x: firstMedian, y: 0.5, text: `${firstMedian.toFixed(2)} min`, placement: 'right' },
              { x: thirdMedian, y: 0.5, text: `${thirdMedian.toFixed(2)} min`, placement: 'right' },
            ],
          },
        ],
      },
    ],
  }
}

function measurements(): Figure {
  const normal = normalDistribution({ mean: 0, standardDeviation: 1 })
  const logNormal = logNormalDistribution({ logMean: 0, logStandardDeviation: 0.5 })
  const chiSquared = chiSquaredDistribution({ degreesOfFreedom: 4 })
  const errors = grid(-4, 4)
  const latencies = grid(0, 4)
  const sums = grid(0, 16)
  const median = chiSquared.quantile(Probability.make(0.5))
  const drop = (label: string, at: number): Series => ({
    label,
    x: [at, at],
    y: [0, chiSquared.density(at)],
    colorIndex: 5,
  })

  return {
    id: 'measurement-models',
    plots: [
      {
        title: 'Symmetric errors, positive right-skewed latencies',
        xLabel: 'Value',
        yLabel: 'Density (per unit)',
        legend: false,
        yTicks: [0, 0.3, 0.6, Math.max(...latencies.map(logNormal.density))].map((value) => ({
          value,
          label: String(Number(value.toFixed(3))),
        })),
        series: [density('Normal', errors, normal), density('Log-normal', latencies, logNormal)],
        notes: [
          { x: -1.5, y: normal.density(-1.5), text: 'normal errors, SD 1', placement: 'left' },
          { x: 0.6, y: logNormal.density(0.6), text: 'log-normal latencies, log SD 0.5', placement: 'left' },
        ],
      },
      {
        title: `4 squared normals: mean ${chiSquared.mean} sits above median ${median.toFixed(2)}`,
        xLabel: 'Sum of squares',
        yLabel: 'Chi-squared density, 4 degrees of freedom',
        legend: false,
        series: [density('Chi-squared', sums, chiSquared), drop('Median', median), drop('Mean', chiSquared.mean)],
        notes: [
          { x: median, y: chiSquared.density(median) / 3, text: 'median', placement: 'left' },
          { x: chiSquared.mean, y: chiSquared.density(chiSquared.mean) / 3, text: 'mean', placement: 'right' },
        ],
      },
    ],
  }
}

function boundedValues(): Figure {
  const uniform = uniformDistribution({ lowerBound: 0, upperBound: 1 })
  const beta = betaDistribution({ alpha: 2, beta: 5 })
  const x = grid(0, 1)
  const betaDensity = x.map(beta.density)
  const mode = x[argmax(betaDensity)]
  const half = 0.5
  const betaBelow = beta.cumulativeProbability(half)
  const uniformBelow = uniform.cumulativeProbability(half)
  const straight = Array.from({ length: 21 }, (_, index) => index / 20)

  return {
    id: 'bounded-values',
    plots: [
      {
        title: `Beta(2, 5) peaks at ${mode.toFixed(1)}, mean ${beta.mean.toFixed(2)}; the uniform is flat`,
        xLabel: 'Value',
        yLabel: 'Density (per unit)',
        series: [
          { label: 'Beta(2, 5)', x, y: betaDensity },
          { label: 'Uniform', x: straight, y: straight.map(uniform.density), colorIndex: 5 },
        ],
      },
      {
        title: `${percent(betaBelow)} of Beta(2, 5) values fall below ${half}, against ${percent(uniformBelow)} uniform`,
        xLabel: 'Value',
        yLabel: 'Probability of a value at or below',
        series: [
          { label: 'Beta(2, 5)', x, y: x.map(beta.cumulativeProbability) },
          { label: 'Uniform', x: straight, y: straight.map(uniform.cumulativeProbability), colorIndex: 5 },
        ],
        notes: [
          { x: half, y: betaBelow, text: percent(betaBelow), placement: 'left' },
          { x: half, y: uniformBelow, text: percent(uniformBelow), placement: 'right' },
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
  const values = integers(counts.length - 1)
  const discreteMean = values.reduce((sum, value) => sum + value * discrete.probability(value), 0)
  const discreteVariance = values.reduce(
    (sum, value) => sum + (value - discreteMean) ** 2 * discrete.probability(value),
    0,
  )
  const payoutMasses = payouts.map(table.probability)
  const x = grid(0, 1)
  const median = continuous.quantile(Probability.make(0.5))

  return {
    id: 'custom-models',
    plots: [
      {
        title: `A probability table: payout ${payouts[argmax(payoutMasses)]} is likeliest, yet the mean is ${signed(table.mean)}`,
        xLabel: 'Payout (units)',
        yLabel: 'Probability mass',
        xTicks: payouts.map((value) => ({ value, label: String(value).replace('-', '−') })),
        yTicks: [0, ...payoutMasses.toSorted((left, right) => left - right)].map((value) => ({
          value,
          label: String(value),
        })),
        series: [mass('Probability table', payouts, table)],
        notes: [{ x: table.mean, y: 0, text: `mean ${signed(table.mean)}`, placement: 'above' }],
      },
      {
        title: `A mass function you supply: mean ${discreteMean}, variance ${discreteVariance}`,
        xLabel: 'Count',
        yLabel: 'Probability mass',
        yTicks: [0, ...new Set(counts.toSorted((left, right) => left - right))].map((value) => ({
          value,
          label: String(value),
        })),
        series: [mass('Custom discrete', values, discrete)],
      },
      {
        title: 'A density you supply, 2x: values pile up toward 1',
        xLabel: 'Value',
        yLabel: 'Density (per unit)',
        series: [density('Custom continuous', x, continuous)],
      },
      {
        title: `Its CDF, x²: half the values exceed ${median.toFixed(2)}`,
        xLabel: 'Value',
        yLabel: 'Probability of a value at or below',
        series: [{ label: 'Custom continuous CDF', x, y: x.map(continuous.cumulativeProbability) }],
        notes: [{ x: median, y: 0.5, text: `median ${median.toFixed(2)}`, placement: 'left' }],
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

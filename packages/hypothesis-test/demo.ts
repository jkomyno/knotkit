import { uniformDistribution } from 'knotkit/distribution'
import { kolmogorovSmirnovTest } from 'knotkit/hypothesis-test'
import type { Demo, DemoResult, Plot } from '../../scripts/demos/types'

const SIGNIFICANCE = 0.05
const CLUSTERED = [0.06, 0.09, 0.18, 0.25, 0.28, 0.33, 0.43, 0.48]
const SPREAD = [0.06, 0.18, 0.33, 0.45, 0.57, 0.68, 0.82, 0.95]

interface Comparison {
  readonly summary: readonly string[]
  readonly plot: Plot
}

const formatP = (pValue: number): string => (pValue > 0.99 ? 'p > 0.99' : `p = ${pValue.toFixed(3)}`)

function compareToUniform(name: string, sample: readonly number[], labelLines = false): Comparison {
  const reference = uniformDistribution({ lowerBound: 0, upperBound: 1 })
  const { statistic, pValue, method } = kolmogorovSmirnovTest(sample, reference)
  const ordered = sample.toSorted((a, b) => a - b)
  const x = [0, ...ordered.flatMap((point) => [point, point]), 1]
  const y = [0, ...ordered.flatMap((_, index) => [index / ordered.length, (index + 1) / ordered.length]), 1]

  let largestGapAt = 0
  let largestGap = 0

  for (const [index, point] of x.entries()) {
    const gap = Math.abs(y[index] - reference.cumulativeProbability(point))

    if (gap > largestGap) {
      largestGapAt = index
      largestGap = gap
    }
  }

  const gapX = x[largestGapAt]
  const nullX = Array.from({ length: 21 }, (_, index) => index / 20)
  const verdict = pValue < SIGNIFICANCE ? 'reject uniform' : 'consistent with uniform'

  return {
    summary: [
      `Compare ${sample.length} ${name} observations against Uniform(0, 1).`,
      `Largest CDF gap D = ${statistic.toFixed(3)}. Two-sided p = ${pValue.toFixed(3)} (${method}).`,
    ],
    plot: {
      title: `${name[0].toUpperCase()}${name.slice(1)}: D = ${statistic.toFixed(2)}, ${formatP(pValue)}, ${verdict}`,
      xLabel: `Observed value (dots mark the ${sample.length} observations)`,
      yLabel: 'Cumulative probability',
      legend: false,
      series: [
        { label: 'Empirical CDF', x, y },
        { label: 'Uniform null CDF', x: nullX, y: nullX.map(reference.cumulativeProbability), colorIndex: 5 },
        {
          label: 'Largest gap',
          x: [gapX, gapX],
          y: [reference.cumulativeProbability(gapX), y[largestGapAt]],
          colorIndex: 1,
        },
        { label: 'Observations', x: ordered, y: ordered.map(() => 0), kind: 'scatter', colorIndex: 0 },
      ],
      notes: [
        {
          x: gapX,
          y: (reference.cumulativeProbability(gapX) + y[largestGapAt]) / 2,
          text: `gap D = ${statistic.toFixed(2)}`,
          placement: 'right',
        },
        ...(labelLines
          ? [
              { x: 0.75, y: 1, text: 'empirical CDF', placement: 'below' as const },
              { x: 0.75, y: 0.75, text: 'uniform null CDF', placement: 'right' as const },
            ]
          : []),
      ],
    },
  }
}

function figure(comparisons: readonly Comparison[]): DemoResult {
  return {
    summary: [
      ...comparisons.flatMap(({ summary }) => summary),
      'Use a one-sample Kolmogorov-Smirnov test for a fully specified continuous null.',
    ],
    figures: [{ id: 'cdf-gap', plots: comparisons.map(({ plot }) => plot) }],
  }
}

export const demo: Demo = {
  title: 'Hypothesis tests for distributions',
  context: 'A goodness-of-fit test compares observations with the pattern predicted by a reference distribution.',
  build: () => figure([compareToUniform('clustered', CLUSTERED, true), compareToUniform('spread', SPREAD)]),
  choices: [
    {
      label: 'Observations spread across the reference interval',
      build: () => figure([compareToUniform('spread', SPREAD, true)]),
    },
  ],
}

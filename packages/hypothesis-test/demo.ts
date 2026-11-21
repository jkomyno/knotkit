import { uniformDistribution } from 'knotkit/distribution'
import { kolmogorovSmirnovTest } from 'knotkit/hypothesis-test'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function compareToUniform(sample: readonly number[]): DemoResult {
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
  return {
    summary: [
      `Compare ${sample.length} fixed observations against Uniform(0, 1).`,
      `Largest CDF gap D = ${statistic.toFixed(3)}. Two-sided p = ${pValue.toFixed(3)} (${method}).`,
      'Use a one-sample Kolmogorov-Smirnov test for a fully specified continuous null.',
    ],
    figures: [
      {
        id: 'cdf-gap',
        plots: [
          {
            title: 'The largest gap is the test statistic',
            xLabel: 'Observation',
            yLabel: 'Cumulative probability',
            series: [
              { label: 'Empirical CDF', x, y },
              {
                label: 'Uniform null CDF',
                x: [0, 1],
                y: [reference.cumulativeProbability(0), reference.cumulativeProbability(1)],
              },
              {
                label: `Largest gap D = ${statistic.toFixed(3)}`,
                x: [gapX, gapX],
                y: [reference.cumulativeProbability(gapX), y[largestGapAt]],
              },
            ],
          },
        ],
      },
    ],
  }
}

const clustered = (): DemoResult => compareToUniform([0.06, 0.09, 0.18, 0.25, 0.28, 0.33, 0.43, 0.48])
const spread = (): DemoResult => compareToUniform([0.06, 0.18, 0.33, 0.45, 0.57, 0.68, 0.82, 0.95])

export const demo: Demo = {
  title: 'Hypothesis tests for distributions',
  context: 'A goodness-of-fit test compares observations with the pattern predicted by a reference distribution.',
  build: clustered,
  choices: [{ label: 'Observations spread across the reference interval', build: spread }],
}

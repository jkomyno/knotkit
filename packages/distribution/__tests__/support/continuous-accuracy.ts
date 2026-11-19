import type { ContinuousDistribution } from '../../src/distribution'
import { Probability } from '../../src/probability'
import { scaledLogMassError, tailError } from './accuracy'

type Evaluation = {
  readonly x: number
  readonly value: string
  readonly logValue: string
  readonly cumulativeProbability: string
  readonly survivalProbability: string
}

type Quantile = {
  readonly probability: number
  readonly value: string
}

/** Compare both natural and log densities and both probability tails to their independent oracle values. */
export function continuousEvaluationError(
  distribution: ContinuousDistribution,
  row: Evaluation,
  tailTolerance: number,
): number {
  const density = distribution.density(row.x)
  const expectedDensity = Number(row.value)
  const densityError =
    expectedDensity === 0
      ? density === 0
        ? 0
        : Infinity
      : expectedDensity < 1e-100
        ? Math.abs(Math.log(density) - Math.log(expectedDensity)) / 1e-12
        : Math.abs(density / expectedDensity - 1) / 1e-13
  return Math.max(
    densityError,
    scaledLogMassError(distribution.logDensity(row.x), Number(row.logValue)),
    scaledTailError(distribution.cumulativeProbability(row.x), Number(row.cumulativeProbability), tailTolerance),
    scaledTailError(distribution.survivalProbability(row.x), Number(row.survivalProbability), tailTolerance),
  )
}

function scaledTailError(actual: number, expected: number, tolerance: number): number {
  return tailError(actual, expected) / (expected < 1e-100 ? 1e-12 : tolerance)
}

/** Compare the forward residual, and the reference quantile when the inverse is well-conditioned. */
export function continuousQuantileError(distribution: ContinuousDistribution, row: Quantile): number {
  const probability = Probability.make(row.probability)
  const quantile = distribution.quantile(probability)
  const reference = Number(row.value)
  const scale = distribution.density(quantile) * Math.abs(quantile)
  const residual = Math.abs(distribution.cumulativeProbability(quantile) - probability)
  const inverseError =
    quantile !== reference && scale >= 0.01 * probability ? Math.abs(quantile / reference - 1) / 1e-10 : 0
  return Math.max(residual / (1e-12 * Math.max(probability, scale)), inverseError)
}

export const invalidArgument: Readonly<{ code: 'INVALID_ARGUMENT' }> = { code: 'INVALID_ARGUMENT' }

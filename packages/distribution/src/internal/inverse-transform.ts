import type { ContinuousDistribution } from '../distribution'
import { openUnitUniform } from './uniform'
import { assertEvaluationPoint } from './validation'

export function inverseTransform(inverse: (p: number) => number): Pick<ContinuousDistribution, 'quantile' | 'draw'> {
  return {
    quantile: (p) => {
      assertEvaluationPoint(p)
      return inverse(p)
    },
    draw: (random) => inverse(openUnitUniform(random)),
  }
}

import type { RandomSource } from '@knotkit/prng'

export interface TokenDistribution {
  readonly probabilities: readonly number[]
  readonly draw: (random: RandomSource) => number
}

export type TokenDistributionFactory = (
  indices: readonly number[],
  probabilities: readonly number[],
) => TokenDistribution

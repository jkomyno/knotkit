import {
  DistributionInvalidInputError,
  Probability,
  isProbabilityVector,
  probabilityTableDistribution,
} from 'knotkit/distribution'
import { SpeculativeDecodingInvalidInputError } from './errors'
import type { TokenDistribution, TokenDistributionFactory } from './injection'

export function probabilityRow(size: number, probabilities: readonly number[]): readonly Probability[] {
  if (!Array.isArray(probabilities) || probabilities.length !== size || !isProbabilityVector(probabilities)) {
    throw new SpeculativeDecodingInvalidInputError(
      'INVALID_PROBABILITY_ROW',
      'a probability row must hold one probability per vocabulary token and sum to one',
    )
  }

  return probabilities
}

export const tokenDistribution: TokenDistributionFactory = (indices, probabilities): TokenDistribution => {
  if (!Array.isArray(probabilities)) {
    throw new SpeculativeDecodingInvalidInputError('INVALID_PROBABILITY_ROW', 'a probability row must be an array')
  }

  try {
    const distribution = probabilityTableDistribution({
      values: indices,
      probabilities: Array.from(probabilities, Probability.make),
    })

    return { probabilities: distribution.parameters.probabilities, draw: distribution.draw }
  } catch (error) {
    if (error instanceof DistributionInvalidInputError) {
      throw new SpeculativeDecodingInvalidInputError('INVALID_PROBABILITY_ROW', error.message)
    }

    throw error
  }
}

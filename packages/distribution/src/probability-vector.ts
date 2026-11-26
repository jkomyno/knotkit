import { compensatedSum } from './internal/compensated-sum'
import { isProbability, type Probability } from './probability'

/** Maximum absolute deviation of the supplied total mass from one. */
export const PROBABILITY_TABLE_SUM_TOLERANCE = 1e-12

export function isUnitTotal(total: number): boolean {
  return Math.abs(total - 1) <= PROBABILITY_TABLE_SUM_TOLERANCE
}

/**
 * Whether every entry is a probability and the compensated total lies within `PROBABILITY_TABLE_SUM_TOLERANCE` of one.
 * This is the rule `probabilityTableDistribution` applies to its masses, without building a distribution. A caller
 * that rejects a vector throws its own error. Takes linear time and constant space.
 */
export function isProbabilityVector(values: ArrayLike<number>): values is ArrayLike<Probability> {
  const add = compensatedSum()

  let total = 0

  for (let i = 0; i < values.length; i += 1) {
    if (!isProbability(values[i])) {
      return false
    }

    total = add(values[i])
  }

  return isUnitTotal(total)
}

import { type BudgetAllocationInstance, allocationValue } from './instance'
import { gainState } from './internal/gains'
import { assertBudget } from './internal/validation'

/** One solver run: the units per channel, the order they were spent in, and what that cost. */
export interface Allocation {
  /** Units given to each channel, never above its bound. */
  readonly units: Int32Array
  /** The channel that received each unit, in spending order. */
  readonly picks: Uint32Array
  /** {@link allocationValue} of `units`. */
  readonly value: number
  /** Marginal-gain evaluations the solver made: the oracle cost, independent of hardware. */
  readonly evaluations: number
}

/**
 * Spend up to `budget` units, one at a time, on channels below their bound. Spending stops early only when every
 * channel is full.
 *
 * @throws {BudgetAllocationInvalidInputError} With `INVALID_BUDGET` unless `budget` is a nonnegative safe integer.
 */
export type AllocationSolver = (instance: BudgetAllocationInstance, budget: number) => Allocation

export function finishAllocation(
  instance: BudgetAllocationInstance,
  units: Int32Array,
  picks: readonly number[],
  evaluations: number,
): Allocation {
  return Object.freeze({ units, picks: Uint32Array.from(picks), value: allocationValue(instance, units), evaluations })
}

/**
 * Unit greedy: every round evaluates every open channel and spends on the largest gain, the lowest channel winning a
 * tie. On a monotone DR-submodular objective each unit is one element of a submodular set function over copies of the
 * channels, so a budget of r units reaches at least `1 − (1 − 1/r)^r` of the optimum (Nemhauser, Wolsey, and Fisher,
 * 1978). O(r · n) evaluations for n channels.
 *
 * @throws {BudgetAllocationInvalidInputError} With `INVALID_BUDGET` unless `budget` is a nonnegative safe integer.
 */
export const greedyAllocation: AllocationSolver = (instance, budget) => {
  assertBudget(budget)
  const { channelCount, bounds } = instance
  const state = gainState(instance)
  const units = new Int32Array(channelCount)
  const picks: number[] = []
  while (picks.length < budget) {
    let best = -1
    let bestGain = Number.NEGATIVE_INFINITY
    for (let channel = 0; channel < channelCount; channel += 1) {
      if (units[channel] < bounds[channel]) {
        const gain = state.gain(channel)
        if (gain > bestGain) {
          best = channel
          bestGain = gain
        }
      }
    }
    if (best < 0) {
      break
    }
    state.spend(best)
    units[best] += 1
    picks.push(best)
  }
  return finishAllocation(instance, units, picks, state.evaluations())
}

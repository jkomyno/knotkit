import type { RandomSource } from '@knotkit/prng'
import { shuffled } from '@knotkit/sampling'
import { type AllocationSolver, finishAllocation } from './greedy-allocation'
import { gainState } from './internal/gains'
import { assertBudget, assertEpsilon } from './internal/validation'

/**
 * The batch size SGL-I evaluates per spent unit: `max(⌊ln(1/ε) · n / r⌋, 1)` for n channels and a budget of r.
 */
export function stochasticGreedySampleSize(channelCount: number, budget: number, epsilon: number): number {
  return Math.max(Math.floor((-Math.log(epsilon) * channelCount) / budget), 1)
}

/**
 * SGL-I, the integer-lattice generalization of stochastic greedy (Mirzasoleiman et al., 2015), ported from the
 * author's MSc thesis code. Each pass shuffles the channels below their bound and splits them into batches of
 * {@link stochasticGreedySampleSize}; each batch spends one unit on its largest gain, the earlier channel in the batch
 * winning a tie. A channel gains at most one unit per pass, so no bound is exceeded.
 *
 * At most one batch of evaluations per spent unit: `r` times the batch size, which is about `n · ln(1/ε)` unless the
 * batch is clamped to one, against `r · n` for {@link greedyAllocation}. The upstream default `ε = 1/(4n)` applies
 * when `epsilon` is omitted.
 *
 * @throws {BudgetAllocationInvalidInputError} With `INVALID_OPTIONS` unless `epsilon` is in (0, 1), or
 * `INVALID_BUDGET` unless `budget` is a nonnegative safe integer.
 * @throws {PrngInvalidInputError} From `@knotkit/prng`, when `random` returns a value outside [0, 1).
 */
export function stochasticGreedyAllocation(random: RandomSource, epsilon?: number): AllocationSolver {
  if (epsilon !== undefined) {
    assertEpsilon(epsilon)
  }
  return (instance, budget) => {
    assertBudget(budget)
    const { channelCount, bounds } = instance
    const state = gainState(instance)
    const units = new Int32Array(channelCount)
    const picks: number[] = []
    const batch = budget === 0 ? 1 : stochasticGreedySampleSize(channelCount, budget, epsilon ?? 1 / (4 * channelCount))
    while (picks.length < budget) {
      const open: number[] = []
      for (let channel = 0; channel < channelCount; channel += 1) {
        if (units[channel] < bounds[channel]) {
          open.push(channel)
        }
      }
      if (open.length === 0) {
        break
      }
      const order = shuffled(random, open)
      for (let start = 0; start < order.length && picks.length < budget; start += batch) {
        let best = order[start]
        let bestGain = state.gain(best)
        for (let i = start + 1; i < Math.min(start + batch, order.length); i += 1) {
          const gain = state.gain(order[i])
          if (gain > bestGain) {
            best = order[i]
            bestGain = gain
          }
        }
        state.spend(best)
        units[best] += 1
        picks.push(best)
      }
    }
    return finishAllocation(instance, units, picks, state.evaluations())
  }
}

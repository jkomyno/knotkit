import { type Order, makeOrder } from '@knotkit/heap'
import { type AllocationSolver, finishAllocation } from './greedy-allocation'
import type { GainBound, GainHeapFactory } from './injection'
import { gainState } from './internal/gains'
import { assertBudget } from './internal/validation'

/** Larger bound first, then the lower channel, so the heap's maximum is the unit greedy would pick. */
export const GAIN_ORDER: Order<GainBound> = makeOrder<GainBound>((a, b) => a.bound - b.bound || b.channel - a.channel)

/**
 * Lazy greedy (Minoux, 1978): keep every open channel's last computed gain in a max-heap. Diminishing returns makes
 * each cached gain an upper bound, so a root computed this round beats every other channel, and only the root is ever
 * re-evaluated. It spends exactly the units {@link greedyAllocation} spends, in the same order, usually with far
 * fewer evaluations.
 *
 * O(n) evaluations to seed the heap, then one per stale root; O(log n) heap work per evaluation.
 *
 * @throws {BudgetAllocationInvalidInputError} With `INVALID_BUDGET` unless `budget` is a nonnegative safe integer.
 */
export function lazyGreedyAllocation(createHeap: GainHeapFactory): AllocationSolver {
  return (instance, budget) => {
    assertBudget(budget)
    const { channelCount, bounds } = instance
    const state = gainState(instance)
    const units = new Int32Array(channelCount)
    const picks: number[] = []
    const seeds: GainBound[] = []
    if (budget > 0) {
      for (let channel = 0; channel < channelCount; channel += 1) {
        if (bounds[channel] > 0) {
          seeds.push({ channel, bound: state.gain(channel), round: 0 })
        }
      }
    }
    const heap = createHeap(GAIN_ORDER, seeds)
    let round = 0
    while (picks.length < budget && heap.size > 0) {
      const { channel, round: computed } = heap.peek()
      if (computed !== round) {
        heap.replaceRoot({ channel, bound: state.gain(channel), round })
        continue
      }
      state.spend(channel)
      units[channel] += 1
      picks.push(channel)
      round += 1
      if (units[channel] === bounds[channel]) {
        heap.pop()
      } else if (picks.length < budget) {
        heap.replaceRoot({ channel, bound: state.gain(channel), round })
      }
    }
    return finishAllocation(instance, units, picks, state.evaluations())
  }
}

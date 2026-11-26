import type { BudgetAllocationInstance } from '../instance'

/**
 * The marginal-gain oracle every solver shares. It keeps each customer's probability of staying inactive, so the gain
 * of one more unit on channel `s`, `Σ_t q_t · p_st`, costs one pass over the channel's edges and spending it
 * multiplies each `q_t` by `1 − p_st`.
 */
export interface GainState {
  /** Gain of one more unit on `channel`; counted as one evaluation. */
  readonly gain: (channel: number) => number
  /** Spend one unit on `channel`. */
  readonly spend: (channel: number) => void
  readonly evaluations: () => number
}

export function gainState(instance: BudgetAllocationInstance): GainState {
  const { channelCount, customerCount, graph } = instance
  const inactive = new Float64Array(customerCount).fill(1)

  let evaluations = 0
  let sum = 0
  const accumulate = (customer: number, probability: number): void => {
    sum += inactive[customer - channelCount] * probability
  }
  const decay = (customer: number, probability: number): void => {
    inactive[customer - channelCount] *= 1 - probability
  }

  return {
    gain: (channel) => {
      evaluations += 1
      sum = 0
      graph.forEachNeighbor(channel, accumulate)
      return sum
    },
    spend: (channel) => {
      graph.forEachNeighbor(channel, decay)
    },
    evaluations: () => evaluations,
  }
}

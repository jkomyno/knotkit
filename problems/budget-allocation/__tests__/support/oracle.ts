import type { RandomSource } from '@knotkit/prng'
import { shuffled } from '@knotkit/sampling'
import type { BudgetAllocationSpec } from '../../src/index'

/**
 * Exact references that share no code with `src/`: the objective evaluated customer by customer from the edge list,
 * the optimum found by enumerating every allocation within the bounds and the budget, and SGL-I written as upstream
 * writes it, comparing objective values rather than maintained gains.
 */

/** Each customer's `[channel, probability]` edges, read once, with a repeated edge kept once as the graph keeps it. */
function customerEdges(spec: BudgetAllocationSpec): [number, number][][] {
  const byCustomer = Array.from({ length: spec.customerCount }, () => [] as [number, number][])
  const seen = new Set<string>()
  for (const [channel, customer, probability] of spec.edges) {
    const key = `${channel}:${customer}`
    if (!seen.has(key)) {
      seen.add(key)
      byCustomer[customer].push([channel, probability])
    }
  }
  return byCustomer
}

function valueOver(byCustomer: readonly (readonly [number, number])[][], units: ArrayLike<number>): number {
  return byCustomer.reduce(
    (total, edges) =>
      total + 1 - edges.reduce((inactive, [channel, p]) => inactive * Math.pow(1 - p, units[channel]), 1),
    0,
  )
}

export function referenceValue(spec: BudgetAllocationSpec, units: ArrayLike<number>): number {
  return valueOver(customerEdges(spec), units)
}

/** The best value over every `x` with `0 ≤ x ≤ bounds` and `Σx ≤ budget`. Exponential: tiny instances only. */
export function referenceOptimum(spec: BudgetAllocationSpec, budget: number): number {
  const byCustomer = customerEdges(spec)
  const units = Array.from({ length: spec.channelCount }, () => 0)
  let best = 0
  const visit = (channel: number, remaining: number): void => {
    if (channel === spec.channelCount) {
      best = Math.max(best, valueOver(byCustomer, units))
      return
    }
    for (let count = 0; count <= Math.min(spec.bounds[channel], remaining); count += 1) {
      units[channel] = count
      visit(channel + 1, remaining - count)
    }
    units[channel] = 0
  }
  visit(0, budget)
  return best
}

/** Greedy's worst-case ratio after r unit steps on a monotone DR-submodular objective. */
export function greedyGuarantee(budget: number): number {
  return budget === 0 ? 1 : 1 - (1 - 1 / budget) ** budget
}

/**
 * SGL-I as the upstream Python writes it: r passes, each shuffling the channels below their bound and splitting them
 * into batches of `batch`, each batch adding the unit whose objective value is largest, the first in the batch on a
 * tie. Returns the picks and the number of objective comparisons.
 */
export function referenceStochasticGreedy(
  spec: BudgetAllocationSpec,
  budget: number,
  batch: number,
  random: RandomSource,
): { picks: number[]; evaluations: number } {
  const byCustomer = customerEdges(spec)
  const units = Array.from({ length: spec.channelCount }, () => 0)
  const picks: number[] = []
  let evaluations = 0
  for (let pass = 0; pass < budget && picks.length < budget; pass += 1) {
    const open = units.flatMap((count, channel) => (count < spec.bounds[channel] ? [channel] : []))
    const order = shuffled(random, open)
    for (let start = 0; start < order.length && picks.length < budget; start += batch) {
      const scored = order.slice(start, start + batch).map((channel) => {
        evaluations += 1
        units[channel] += 1
        const value = valueOver(byCustomer, units)
        units[channel] -= 1
        return [channel, value] as const
      })
      const [best] = scored.reduce((winner, candidate) => (candidate[1] > winner[1] ? candidate : winner))
      units[best] += 1
      picks.push(best)
    }
  }
  return { picks, evaluations }
}

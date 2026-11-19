import { type Allocation, finishAllocation, greedyAllocation } from './greedy-allocation'
import { type BudgetAllocationInstance, allocationValue } from './instance'
import { type Box, bestVertex, frankWolfe } from './internal/frank-wolfe'
import { gainState } from './internal/gains'
import { assertBudget, assertLimit, assertTolerance } from './internal/validation'

/**
 * A branch-and-bound run: the best allocation found and how far from optimal it can be. Its `picks` are the order the
 * incumbent was built in: greedy's spending order when no node improved on greedy, otherwise the rounded-down units by
 * channel followed by the units the completion spent.
 */
export interface BranchAndBoundAllocation extends Allocation {
  /** At least the optimum. Within `tolerance` of `value` when `optimal` is true. */
  readonly upperBound: number
  /** True when the search closed every node, so `value` is optimal up to `tolerance`. */
  readonly optimal: boolean
  /** Search nodes whose relaxation was solved. */
  readonly nodes: number
}

export interface BranchAndBoundOptions {
  /** Stop after solving this many nodes and report the open bound. Defaults to 100000. */
  readonly nodeLimit?: number
  /** Frank–Wolfe iterations per node. Defaults to 50. */
  readonly iterations?: number
  /** Prune a node whose bound exceeds the incumbent's value by at most this fraction of it. Defaults to `1e-9`. */
  readonly tolerance?: number
}

interface SearchNode {
  readonly lower: Int32Array
  readonly upper: Int32Array
  readonly bound: number
  /** The parent's supergradient, whose best vertex in this node starts the ascent. */
  readonly gradient: Float64Array
}

/**
 * Branch and bound over per-channel unit ranges. Each node bounds its range with the concave relaxation that
 * {@link relaxationBound} solves, rounds the fractional point down and completes it with unit greedy to improve the
 * incumbent, and splits the most fractional channel's range in two. Nodes are explored depth first, and the search
 * starts from {@link greedyAllocation}'s allocation. Budget allocation is NP-hard, so the node count can grow
 * exponentially; `nodeLimit` caps it and the result then reports the largest open bound.
 *
 * @throws {BudgetAllocationInvalidInputError} With `INVALID_OPTIONS` for a node limit or iteration count that is not
 * a positive integer or a tolerance outside [0, 1), or `INVALID_BUDGET` unless `budget` is a nonnegative safe
 * integer.
 */
export function branchAndBoundAllocation(
  options: BranchAndBoundOptions = {},
): (instance: BudgetAllocationInstance, budget: number) => BranchAndBoundAllocation {
  const { nodeLimit = 100_000, iterations = 50, tolerance = 1e-9 } = options
  assertLimit('nodeLimit', nodeLimit)
  assertLimit('iterations', iterations)
  assertTolerance(tolerance)
  return (instance, budget) => {
    assertBudget(budget)
    const { channelCount, bounds } = instance
    const greedy = greedyAllocation(instance, budget)
    let best = greedy.units
    let bestPicks: readonly number[] = Array.from(greedy.picks)
    let bestValue = greedy.value
    let evaluations = greedy.evaluations
    let closedBound = bestValue
    const threshold = (): number => bestValue * (1 + tolerance)
    const stack: SearchNode[] = [
      {
        lower: new Int32Array(channelCount),
        upper: bounds.map((bound) => Math.min(bound, budget)),
        bound: Number.POSITIVE_INFINITY,
        gradient: new Float64Array(channelCount),
      },
    ]
    const start = new Float64Array(channelCount)
    let nodes = 0
    while (nodes < nodeLimit) {
      const node = stack.pop()
      if (node === undefined) {
        break
      }
      if (node.bound <= threshold()) {
        closedBound = Math.max(closedBound, node.bound)
        continue
      }
      nodes += 1
      const box: Box = { lower: node.lower, upper: node.upper, budget }
      bestVertex(node.gradient, box, start)
      const relaxed = frankWolfe(instance, box, start, { iterations, tolerance, stopAt: threshold() })
      evaluations += relaxed.evaluations
      const completed = complete(instance, box, relaxed.point)
      evaluations += completed.evaluations
      if (completed.value > bestValue) {
        best = completed.units
        bestPicks = completed.picks
        bestValue = completed.value
      }
      const bound = Math.min(node.bound, relaxed.upperBound)
      if (bound <= threshold()) {
        closedBound = Math.max(closedBound, bound)
        continue
      }
      const channel = branchingChannel(box, relaxed.point)
      if (channel < 0) {
        continue
      }
      const split = Math.min(Math.max(Math.floor(relaxed.point[channel]), node.lower[channel]), node.upper[channel] - 1)
      const below = {
        ...node,
        upper: Int32Array.from(node.upper),
        bound,
        gradient: relaxed.gradient,
      }
      below.upper[channel] = split
      const above = {
        ...node,
        lower: Int32Array.from(node.lower),
        bound,
        gradient: relaxed.gradient,
      }
      above.lower[channel] = split + 1
      const children = above.lower.reduce((total, units) => total + units, 0) <= budget ? [below, above] : [below]
      if (children.length === 2 && relaxed.point[channel] - split < 0.5) {
        children.reverse()
      }
      stack.push(...children)
    }
    const openBound = stack.reduce((bound, node) => Math.max(bound, node.bound), closedBound)
    return Object.freeze({
      ...finishAllocation(instance, best, bestPicks, evaluations),
      upperBound: Math.max(openBound, bestValue),
      optimal: stack.length === 0,
      nodes,
    })
  }
}

/** The open channel whose relaxed units are furthest from an integer, the widest range when none is fractional. */
function branchingChannel(box: Box, point: Float64Array): number {
  let channel = -1
  let score = -1
  for (let candidate = 0; candidate < point.length; candidate += 1) {
    const width = box.upper[candidate] - box.lower[candidate]
    if (width > 0) {
      const fraction = point[candidate] - Math.floor(point[candidate])
      const distance = Math.min(fraction, 1 - fraction)
      const candidateScore = distance > 1e-9 ? 1 + distance : width / (1 + width)
      if (candidateScore > score) {
        channel = candidate
        score = candidateScore
      }
    }
  }
  return channel
}

/** Round the relaxed point down within the box, then spend what remains of the budget with unit greedy. */
function complete(
  instance: BudgetAllocationInstance,
  box: Box,
  point: Float64Array,
): { units: Int32Array; picks: number[]; value: number; evaluations: number } {
  const { channelCount } = instance
  const state = gainState(instance)
  const units = new Int32Array(channelCount)
  const picks: number[] = []
  let remaining = box.budget
  for (let channel = 0; channel < channelCount; channel += 1) {
    const rounded = Math.min(Math.max(Math.floor(point[channel] + 1e-9), box.lower[channel]), box.upper[channel])
    units[channel] = rounded
    remaining -= rounded
    for (let unit = 0; unit < rounded; unit += 1) {
      state.spend(channel)
      picks.push(channel)
    }
  }
  while (remaining > 0) {
    let pick = -1
    let pickGain = Number.NEGATIVE_INFINITY
    for (let channel = 0; channel < channelCount; channel += 1) {
      if (units[channel] < box.upper[channel]) {
        const gain = state.gain(channel)
        if (gain > pickGain) {
          pick = channel
          pickGain = gain
        }
      }
    }
    if (pick < 0) {
      break
    }
    state.spend(pick)
    units[pick] += 1
    picks.push(pick)
    remaining -= 1
  }
  return { units, picks, value: allocationValue(instance, units), evaluations: state.evaluations() }
}

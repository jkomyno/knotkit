import type { Adjacency, GraphEdgeTuple } from '@knotkit/graph'
import type { InstanceGraphFactory } from './injection'
import { assertEdge, assertShape } from './internal/validation'

/**
 * A budget allocation instance (Alon, Gamzu, and Tennenholtz, 2012): channels, customers, and the probability that one
 * unit of budget on channel `s` activates customer `t`.
 *
 * Vertices `0 … channelCount - 1` are channels and `channelCount … channelCount + customerCount - 1` are customers.
 * Each directed, weighted edge runs from a channel to a customer, weighted by its activation probability.
 */
export interface BudgetAllocationInstance {
  readonly channelCount: number
  readonly customerCount: number
  /** The most units channel `s` may receive. */
  readonly bounds: Int32Array
  readonly graph: Adjacency
}

/** The plain description an instance is built from. */
export interface BudgetAllocationSpec {
  readonly channelCount: number
  readonly customerCount: number
  readonly bounds: readonly number[]
  /** `[channel, customer, probability]`, with the customer numbered from zero. */
  readonly edges: Iterable<readonly [number, number, number]>
}

/**
 * Validate a description and store its influence edges in the injected graph layout.
 *
 * O(n + m) for n vertices and m edges, plus the layout's build cost.
 *
 * @throws {BudgetAllocationInvalidInputError} With `INVALID_INSTANCE` for a count, bound, endpoint, or probability
 * outside its range.
 * @throws {GraphInvalidInputError} From `@knotkit/graph`, for a repeated edge with a different probability.
 */
export function budgetAllocationInstance(
  spec: BudgetAllocationSpec,
  createGraph: InstanceGraphFactory,
): BudgetAllocationInstance {
  const { channelCount, customerCount, bounds } = spec
  assertShape(channelCount, customerCount, bounds)
  const edges: GraphEdgeTuple[] = []
  for (const edge of spec.edges) {
    assertEdge(edge, channelCount, customerCount)
    edges.push([edge[0], channelCount + edge[1], edge[2]])
  }
  const graph = createGraph({
    vertexCount: channelCount + customerCount,
    directed: true,
    weighted: true,
    edges,
  })
  return Object.freeze({ channelCount, customerCount, bounds: Int32Array.from(bounds), graph })
}

/**
 * The expected number of activated customers under an allocation, from the definition:
 * `Σ_t 1 − Π_s (1 − p_st)^{x_s}`. Monotone and DR-submodular in `x`. Each product is accumulated as
 * `Σ_s x_s · log1p(−p_st)` and read back with `expm1`, so a probability too small to change `1 − p` still counts.
 *
 * O(n + m). Units beyond a channel's bound are evaluated as given.
 */
export function allocationValue(instance: BudgetAllocationInstance, units: ArrayLike<number>): number {
  const { channelCount, customerCount, graph } = instance
  const logInactive = new Float64Array(customerCount)
  for (let channel = 0; channel < channelCount; channel += 1) {
    const count = units[channel]
    if (count > 0) {
      graph.forEachNeighbor(channel, (customer, probability) => {
        logInactive[customer - channelCount] += count * Math.log1p(-probability)
      })
    }
  }
  let value = 0
  for (let customer = 0; customer < customerCount; customer += 1) {
    value -= Math.expm1(logInactive[customer])
  }
  return value
}

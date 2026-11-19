import type { BinaryHeap, Order } from '@knotkit/heap'
import type { Graph, GraphOptions } from '@knotkit/graph'

/** A channel's cached marginal gain, valid as of the greedy round it was computed in. */
export interface GainBound {
  readonly channel: number
  /** The gain of one more unit when computed; by DR-submodularity, an upper bound on every later gain. */
  readonly bound: number
  readonly round: number
}

/**
 * Build a max-heap of gain bounds under `order` from the initial bounds. Lazy greedy only peeks, pops, and replaces
 * the root, so any heap with those three members serves. This module declares contracts only and imports nothing
 * concrete.
 */
export type GainHeapFactory = (
  order: Order<GainBound>,
  entries: Iterable<GainBound>,
) => Pick<BinaryHeap<GainBound>, 'size' | 'peek' | 'pop' | 'replaceRoot'>

/** Store an instance's directed, weighted influence edges. */
export type InstanceGraphFactory = (options: GraphOptions) => Graph

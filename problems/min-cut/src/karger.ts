import type { RandomSource } from '@knotkit/prng'
import type { Graph } from './graph'
import type { DisjointSetFactory } from './injection'
import { indexedDisjointSetFactory } from './injectables'
import { contractTo, initialContractedGraph, remainingCut } from './internal/contraction'
import { assertSolvableGraph, assertTrialCount } from './internal/validation'
import type { MinCutResult } from './min-cut-result'

/** Caller-controlled dependencies and budget for classic Karger. */
export interface KargerOptions {
  /** Number of independent full contractions to execute. */
  readonly trials: number
  /** Random source consumed by uniform edge sampling. */
  readonly random: RandomSource
  /** Disjoint-set layout used during contraction. Defaults to indexed storage. */
  readonly disjointSet?: DisjointSetFactory
}

/**
 * Search for an undirected multigraph's minimum cut with classic Karger.
 *
 * A trial repeatedly samples uniformly from the original edge list, rejecting
 * edges whose endpoints are already in one component, until two components
 * remain. Sampling edge entries rather than distinct endpoint pairs preserves
 * the multiplicity that gives Karger's contraction its probability bound.
 *
 * The solver applies exactly the caller's budget and does not mutate `graph`.
 */
export function karger(graph: Graph, options: KargerOptions): MinCutResult {
  assertSolvableGraph(graph)
  assertTrialCount(options.trials)

  const disjointSet = options.disjointSet ?? indexedDisjointSetFactory
  const initial = initialContractedGraph(graph)
  let best = remainingCut(contractTo(initial, 2, options.random, disjointSet))
  let discoveryTrial = 1

  for (let trial = 2; trial <= options.trials; trial += 1) {
    const candidate = remainingCut(contractTo(initial, 2, options.random, disjointSet))

    if (candidate.cutSize < best.cutSize) {
      best = candidate
      discoveryTrial = trial
    }
  }

  return Object.freeze({
    cutSize: best.cutSize,
    partitions: best.partitions,
    trials: options.trials,
    discoveryTrial,
  })
}

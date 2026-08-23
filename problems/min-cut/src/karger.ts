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
 * Search for an undirected multigraph's minimum cut with classic Karger,
 * running over whichever disjoint-set layout `options.disjointSet` builds.
 *
 * A trial repeatedly samples uniformly from the original edge list, rejecting
 * edges whose endpoints are already in one component, until two components
 * remain. Sampling edge entries rather than distinct endpoint pairs preserves
 * the multiplicity that gives Karger's contraction its probability bound.
 *
 * One trial costs `O(m α(n))` expected and succeeds with probability at
 * least `2 / (n(n - 1))`; see {@link estimateKargerTrials} for turning a
 * target failure probability into `options.trials`. The solver applies
 * exactly the caller's budget, consumes `options.random` deterministically,
 * and does not mutate `graph`. The first trial to reach the best cut size
 * wins, so a later equal-size cut never replaces it.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_GRAPH`,
 * `TOO_FEW_VERTICES`, or `DISCONNECTED_GRAPH` for a graph no global cut is
 * defined over, or `INVALID_TRIAL_COUNT` when `options.trials` is not a
 * positive safe integer.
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

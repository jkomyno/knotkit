import type { RandomSource } from '@knotkit/prng'
import type { Graph } from './graph'
import type { DisjointSetFactory } from './injection'
import { indexedDisjointSetFactory } from './injectables'
import {
  betterCut,
  contractTo,
  cutFromSides,
  initialContractedGraph,
  type ContractedGraph,
  type CutCandidate,
} from './internal/contraction'
import { assertSolvableGraph, assertTrialCount } from './internal/validation'
import type { MinCutResult } from './min-cut-result'

const EXACT_ENUMERATION_THRESHOLD = 6

/** Caller-controlled dependencies and budget for Karger-Stein. */
export interface KargerSteinOptions {
  /** Number of independent recursive searches to execute. */
  readonly trials: number
  /** Random source consumed by uniform edge sampling. */
  readonly random: RandomSource
  /** Disjoint-set layout used during contraction. Defaults to indexed storage. */
  readonly disjointSet?: DisjointSetFactory
}

/** Enumerate every non-trivial bipartition while fixing supervertex 0 on the left. */
function exactMinCut(graph: ContractedGraph): CutCandidate {
  const partitionCount = 2 ** (graph.vertexCount - 1)
  let best: CutCandidate | undefined

  for (let mask = 1; mask < partitionCount; mask += 1) {
    const rightSide = Array.from({ length: graph.vertexCount }, () => false)

    for (let vertex = 1; vertex < graph.vertexCount; vertex += 1) {
      rightSide[vertex] = (mask & (1 << (vertex - 1))) !== 0
    }

    let cutSize = 0

    for (let edge = 0; edge < graph.edgeU.length; edge += 1) {
      if (rightSide[graph.edgeU[edge]] !== rightSide[graph.edgeV[edge]]) {
        cutSize += 1
      }
    }

    const candidate = cutFromSides(graph, rightSide, cutSize)
    best = best === undefined ? candidate : betterCut(best, candidate)
  }

  if (best === undefined) {
    throw new Error('Exact minimum-cut enumeration requires at least two vertices')
  }

  return best
}

function recursiveMinCut(graph: ContractedGraph, random: RandomSource, disjointSet: DisjointSetFactory): CutCandidate {
  if (graph.vertexCount <= EXACT_ENUMERATION_THRESHOLD) {
    return exactMinCut(graph)
  }

  // Karger and Stein contract each branch to ceil(1 + n / sqrt(2)). The
  // additive term is part of the analyzed recurrence and avoids contracting
  // too aggressively at the small sizes immediately above the exact base.
  const target = Math.ceil(1 + graph.vertexCount / Math.SQRT2)
  const left = contractTo(graph, target, random, disjointSet)
  const right = contractTo(graph, target, random, disjointSet)

  return betterCut(recursiveMinCut(left, random, disjointSet), recursiveMinCut(right, random, disjointSet))
}

/**
 * Search for an undirected multigraph's minimum cut with Karger-Stein.
 *
 * Each recursive step makes two independently randomized contractions to
 * `ceil(1 + n / sqrt(2))` supervertices, then keeps the better recursive cut.
 * At six or fewer supervertices every remaining bipartition is enumerated, so
 * the base case contributes no additional failure probability.
 */
export function kargerStein(graph: Graph, options: KargerSteinOptions): MinCutResult {
  assertSolvableGraph(graph)
  assertTrialCount(options.trials)

  const disjointSet = options.disjointSet ?? indexedDisjointSetFactory
  const initial = initialContractedGraph(graph)
  let best = recursiveMinCut(initial, options.random, disjointSet)
  let discoveryTrial = 1

  for (let trial = 2; trial <= options.trials; trial += 1) {
    const candidate = recursiveMinCut(initial, options.random, disjointSet)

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

import type { TrialCount } from './trial-count'
import type { RandomSource } from 'knotkit/prng'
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
import { assertSolvableGraph } from './internal/validation'
import type { MinCutResult } from './min-cut-result'

const EXACT_ENUMERATION_THRESHOLD = 6

/** Caller-controlled dependencies and budget for Karger-Stein. */
export interface KargerSteinOptions {
  /** Number of independent recursive searches to execute. */
  readonly trials: TrialCount
  /** Random source consumed by uniform edge sampling. */
  readonly random: RandomSource
  /** Disjoint-set layout used during contraction. Defaults to indexed storage. */
  readonly disjointSet?: DisjointSetFactory
}

/**
 * At most six supervertices remain. Count parallel edges once, then score each
 * bipartition by adding one vertex to a previously scored right side. Edges
 * into the old right side stop crossing; its other incident edges start crossing.
 * Vertex zero stays on the left to avoid counting each cut twice.
 */
function exactMinCut(graph: ContractedGraph): CutCandidate {
  const { vertexCount } = graph
  const weights = new Float64Array(vertexCount * vertexCount)
  const degrees = new Float64Array(vertexCount)

  for (let edge = 0; edge < graph.edgeU.length; edge += 1) {
    const u = graph.edgeU[edge]
    const v = graph.edgeV[edge]

    weights[u * vertexCount + v] += 1
    weights[v * vertexCount + u] += 1
    degrees[u] += 1
    degrees[v] += 1
  }

  const sizes = new Float64Array(1 << (vertexCount - 1))

  let bestMask = 1

  for (let vertex = 1; vertex < vertexCount; vertex += 1) {
    const bit = 1 << (vertex - 1)

    for (let previous = 0; previous < bit; previous += 1) {
      let size = sizes[previous] + degrees[vertex]

      for (let other = 1; other < vertex; other += 1) {
        if ((previous & (1 << (other - 1))) !== 0) {
          size -= 2 * weights[vertex * vertexCount + other]
        }
      }

      const mask = previous | bit

      sizes[mask] = size

      if (size < sizes[bestMask]) {
        bestMask = mask
      }
    }
  }

  // Only minimum cuts need their original vertices expanded and sorted for the tie break.
  const candidate = (mask: number): CutCandidate =>
    cutFromSides(
      graph,
      Array.from({ length: vertexCount }, (_, vertex) => vertex > 0 && (mask & (1 << (vertex - 1))) !== 0),
      sizes[mask],
    )

  let best = candidate(bestMask)

  for (let mask = bestMask + 1; mask < sizes.length; mask += 1) {
    if (sizes[mask] === best.cutSize) {
      best = betterCut(best, candidate(mask))
    }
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
 * Search for an undirected multigraph's minimum cut with Karger-Stein,
 * running over whichever disjoint-set layout `options.disjointSet` builds.
 *
 * Each recursive step makes two independently randomized contractions to
 * `ceil(1 + n / sqrt(2))` supervertices, then keeps the better recursive cut.
 * At six or fewer supervertices every remaining bipartition is enumerated, so
 * the base case contributes no additional failure probability.
 *
 * One run costs `O(n² log n)` and succeeds with probability at least
 * `1 / (2 Hₙ - 2)`; see {@link estimateKargerSteinTrials} for turning a
 * target failure probability into `options.trials`. The solver applies
 * exactly the caller's budget, consumes `options.random` deterministically,
 * and does not mutate `graph`. Equal-size cuts are resolved toward the
 * lexicographically smallest partition, so a seed replays to an identical
 * result across layouts.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_GRAPH`,
 * `TOO_FEW_VERTICES`, or `DISCONNECTED_GRAPH` for a graph no global cut is
 * defined over.
 */
export function kargerStein(graph: Graph, options: KargerSteinOptions): MinCutResult {
  assertSolvableGraph(graph)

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

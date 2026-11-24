import type { RandomSource } from 'knotkit/prng'
import type { Graph } from './graph'
import { type CertificateParameters, type CertificateStats, certificateForest } from './internal/certificate'
import { edgeOrder } from './internal/edge-order'
import { assertHasVertices, graphEdgeList, spanningResult } from './internal/spanning-result'
import type { MstResult } from './mst-result'

export type { CertificateParameters, CertificateStats }

/** Scale of the paper's `t = γ·d³`. The paper needs `γ ≥ 128`. */
const GAMMA = 2
/** Scale of the paper's `r = 8t³`, which this replaces with `r = ρ·t³`. */
const RHO = 1 / 4

/**
 * The constants this package runs {@link certificateMst} with: the paper's
 * `t = γ·d³` blocks and `r = ρ·t³` covering threshold at depth `d`, at
 * `γ = 2` and `ρ = 1/4` instead of `γ ≥ 128` and `ρ = 8`.
 *
 * The paper's values give 16,384 rounds in the first call and a quota of
 * `r² ≈ 2.8 · 10¹⁶` declared edges per vertex, so every vertex of a real
 * graph declares all its edges and the certificate does no work. These keep
 * the shape: `t` grows with depth, and `r` grows fast enough that deeper
 * calls stop covering and the recursion bottoms out.
 */
export const CERTIFICATE_PARAMETERS: CertificateParameters = Object.freeze({
  density: 32,
  blocks: (depth: number) => Math.ceil(GAMMA * depth ** 3),
  portalThreshold: (depth: number) => Math.max(2, Math.round(RHO * Math.ceil(GAMMA * depth ** 3) ** 3)),
})

/** Options {@link certificateMst} accepts. */
export interface CertificateMstOptions {
  /** Draws the round each edge acts in. The result does not depend on it; the cost does. */
  readonly random: RandomSource
  /** Overrides {@link CERTIFICATE_PARAMETERS}. The result is a minimum spanning tree for any choice. */
  readonly parameters?: CertificateParameters
  /** Receives the run's counters once the tree is found. */
  readonly onStats?: (stats: CertificateStats) => void
}

/**
 * Compute a minimum spanning tree with the comparison-optimal algorithm of
 * Khanna, Putterman and Song (2026): a few Borůvka phases, then a
 * certificate forest F built by projecting edges onto portals, then a
 * recursion on F and the edges F does not support.
 *
 * The paper proves the comparison count is `O(m)` with constants it never
 * fixes, and gets an `O(m)` running time only through the decision-tree
 * construction of Pettie and Ramachandran (2002). This is the comparison
 * algorithm itself, with two substitutions the README states: a random
 * schedule drawn from `options.random` for the one Lemma 3.11 finds by
 * enumeration, and exact preferred actions for the sampled estimates of
 * Section 3.5.
 *
 * Every forest edge comes from an exact recursive call and every dropped edge
 * is the heaviest on a cycle, so the result is a minimum spanning tree for
 * any {@link CertificateParameters}; the parameters move only the cost.
 *
 * Does not mutate `graph`.
 *
 * @throws {MstInvalidInputError} With code `EMPTY_GRAPH` when the graph has
 * no vertices, or `DISCONNECTED_GRAPH` when it has more than one component.
 */
export function certificateMst(graph: Graph, options: CertificateMstOptions): MstResult {
  assertHasVertices(graph)

  const { forest, stats } = certificateForest(
    graphEdgeList(graph),
    edgeOrder(graph.edgeW),
    options.parameters ?? CERTIFICATE_PARAMETERS,
    options.random,
  )

  options.onStats?.(stats)

  return spanningResult(graph, forest)
}

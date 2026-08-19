import { fc } from '@fast-check/vitest'
import { type Graph, parseGraph } from 'src'

/**
 * A generated graph, kept alongside the spanning tree it was built from.
 *
 * Connectivity is constructed rather than filtered: every vertex above the
 * root attaches to an earlier one, which guarantees a spanning tree exists
 * before any extra edge is added. Rejection-sampling random edge sets for
 * connectivity would discard most draws at the sizes that matter.
 *
 * `treeParents` is retained because it hands the property suite a known cycle
 * for free: the seeded tree plus any one extra edge closes exactly one.
 */
export interface GeneratedGraph {
  readonly vertexCount: number
  /** Parent of each vertex in the seeding tree; `treeParents[0]` is `-1`. */
  readonly treeParents: readonly number[]
  /** Every edge as 0-based `[u, v, weight]`, the seeding tree first. */
  readonly edges: readonly (readonly [number, number, number])[]
}

/** Render a generated graph into the upstream text format and parse it, so tests exercise the real parser. */
export function toGraph(generated: GeneratedGraph): Graph {
  const lines = generated.edges.map(([u, v, w]) => `${u + 1} ${v + 1} ${w}`)

  return parseGraph(`${generated.vertexCount} ${generated.edges.length}\n${lines.join('\n')}\n`)
}

/** Replace every weight, keeping the structure. */
export function withWeights(generated: GeneratedGraph, weights: readonly number[]): GeneratedGraph {
  return {
    ...generated,
    edges: generated.edges.map(([u, v], index) => [u, v, weights[index % weights.length]] as const),
  }
}

const WEIGHT = fc.integer({ min: -1_000, max: 1_000 })

/**
 * Connected weighted graphs of up to 60 vertices — small enough that the
 * `O(m · n)` naive reference stays inside a default `fast-check` run.
 */
export const connectedGraphArb: fc.Arbitrary<GeneratedGraph> = fc
  .integer({ min: 1, max: 60 })
  .chain((vertexCount) =>
    fc.record({
      vertexCount: fc.constant(vertexCount),
      // Attachment point of each non-root vertex: strictly earlier, so the
      // result is acyclic and spanning by construction.
      attachments: fc.tuple(...Array.from({ length: Math.max(0, vertexCount - 1) }, (_u, i) => fc.nat({ max: i }))),
      treeWeights: fc.array(WEIGHT, { minLength: vertexCount, maxLength: vertexCount }),
      extras: fc.array(fc.tuple(fc.nat({ max: vertexCount - 1 }), fc.nat({ max: vertexCount - 1 }), WEIGHT), {
        maxLength: 3 * vertexCount,
      }),
    }),
  )
  .map(({ vertexCount, attachments, treeWeights, extras }) => {
    const treeParents = [-1, ...attachments]
    const edges: (readonly [number, number, number])[] = attachments.map(
      (parent, index) => [parent, index + 1, treeWeights[index]] as const,
    )

    return { vertexCount, treeParents, edges: [...edges, ...extras] }
  })

/**
 * Graphs with at least two components: two independently connected halves and
 * no edge between them, so every solver must reject them the same way.
 */
export const disconnectedGraphArb: fc.Arbitrary<GeneratedGraph> = fc
  .tuple(connectedGraphArb, connectedGraphArb)
  .map(([left, right]) => ({
    vertexCount: left.vertexCount + right.vertexCount,
    treeParents: [
      ...left.treeParents,
      ...right.treeParents.map((parent) => (parent === -1 ? -1 : parent + left.vertexCount)),
    ],
    edges: [...left.edges, ...right.edges.map(([u, v, w]) => [u + left.vertexCount, v + left.vertexCount, w] as const)],
  }))

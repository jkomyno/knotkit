import fc from 'fast-check'
import type { RoadNetwork } from 'src'

/** Few enough vertices that a brute-force oracle runs in the same test budget as the search under test. */
const MAX_GENERATED_VERTEX_TOTAL = 6

/** Enough edges, repetitions included, that a generated network holds a path around a cycle and a second copy of one edge. */
const MAX_EDGE_COUNT = 18

/** One generated network as plain numbers, so a counterexample prints as data instead of as typed arrays. */
export interface NetworkSpec {
  /** Vertex labels the file would declare, `1..vertexTotal`. Vertex `0` stays isolated. */
  readonly vertexTotal: number
  /** Edges as `[source, target, weight]`, in generation order, repeated pairs kept. */
  readonly edges: readonly (readonly [source: number, target: number, weight: number])[]
}

/** A generated network together with the query to run over it. */
export interface NetworkCase {
  readonly spec: NetworkSpec
  /** One to three distinct start vertices, in the generated order. */
  readonly sources: readonly number[]
  /** The vertex a target-bounded query stops at. */
  readonly target: number
}

/** Build the frozen network shape a parsed file produces, from a generated spec. */
export function networkOf(spec: NetworkSpec): RoadNetwork {
  const edgeCount = spec.edges.length
  const sources = new Int32Array(edgeCount)
  const targets = new Int32Array(edgeCount)
  const weights = new Float64Array(edgeCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const [source, target, weight] = spec.edges[edge]
    sources[edge] = source
    targets[edge] = target
    weights[edge] = weight
  }

  return Object.freeze({ vertexCount: spec.vertexTotal + 1, sources, targets, weights })
}

/**
 * Small directed weighted networks with repeated edges allowed and self-loops
 * excluded, plus a query over them.
 *
 * Vertices come first because every later choice is bounded by them, so the
 * generators chain rather than filter.
 */
export function networkCaseArbitrary(): fc.Arbitrary<NetworkCase> {
  return fc.integer({ min: 1, max: MAX_GENERATED_VERTEX_TOTAL }).chain((vertexTotal) =>
    fc
      .record({
        edges: fc.array(
          fc.tuple(
            fc.integer({ min: 1, max: vertexTotal }),
            fc.integer({ min: 1, max: vertexTotal }),
            fc.integer({ min: 0, max: 20 }),
          ),
          { minLength: 0, maxLength: MAX_EDGE_COUNT },
        ),
        sources: fc.uniqueArray(fc.integer({ min: 1, max: vertexTotal }), { minLength: 1, maxLength: 3 }),
        target: fc.integer({ min: 1, max: vertexTotal }),
      })
      .map(
        ({ edges, sources, target }): NetworkCase => ({
          spec: { vertexTotal, edges: edges.filter(([source, to]) => source !== to) },
          sources,
          target,
        }),
      ),
  )
}

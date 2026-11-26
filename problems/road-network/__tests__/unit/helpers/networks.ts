import fc from 'fast-check'
import type { RoadNetwork } from 'src'

const MAX_GENERATED_VERTEX_TOTAL = 6

const MAX_EDGE_COUNT = 18

export interface NetworkSpec {
  readonly vertexTotal: number
  readonly edges: readonly (readonly [source: number, target: number, weight: number])[]
}

export interface NetworkCase {
  readonly spec: NetworkSpec
  readonly sources: readonly number[]
  readonly target: number
}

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
      .map(({ edges, sources, target }): NetworkCase => ({
        spec: { vertexTotal, edges: edges.filter(([source, to]) => source !== to) },
        sources,
        target,
      })),
  )
}

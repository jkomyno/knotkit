import fc from 'fast-check'
import { type Graph, parseGraph } from 'src'

export interface GeneratedGraph {
  readonly vertexCount: number
  readonly treeParents: readonly number[]
  readonly edges: readonly (readonly [number, number, number])[]
}

export function toGraph(generated: GeneratedGraph): Graph {
  const lines = generated.edges.map(([u, v, w]) => `${u + 1} ${v + 1} ${w}`)

  return parseGraph(`${generated.vertexCount} ${generated.edges.length}\n${lines.join('\n')}\n`)
}

export function withWeights(generated: GeneratedGraph, weights: readonly number[]): GeneratedGraph {
  return {
    ...generated,
    edges: generated.edges.map(([u, v], index) => [u, v, weights[index % weights.length]] as const),
  }
}

const WEIGHT = fc.integer({ min: -1_000, max: 1_000 })

export const connectedGraphArb: fc.Arbitrary<GeneratedGraph> = fc
  .integer({ min: 1, max: 60 })
  .chain((vertexCount) =>
    fc.record({
      vertexCount: fc.constant(vertexCount),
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

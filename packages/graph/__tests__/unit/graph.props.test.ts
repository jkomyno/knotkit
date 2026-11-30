import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import { __GRAPH_LAYOUTS } from '../../src'
import {
  build,
  edgeTuples,
  factories,
  graphSpecArbitrary,
  modelEdges,
  modelOf,
  modelPredecessors,
  supports,
  walked,
} from './helpers/harness'

describe.each(factories)('%s against the reference model', (kind, create) => {
  it('answers every read member as the model does, under every flag combination', () => {
    fc.assert(
      fc.property(graphSpecArbitrary(), (spec) => {
        fc.pre(supports(kind, spec))
        const graph = build(create, spec)
        const model = modelOf(spec)

        expect(graph.kind).toBe(kind)
        expect(graph.vertexCount).toBe(model.vertexCount)
        expect(graph.edgeCount).toBe(model.edgeCount)
        expect(graph.directed).toBe(spec.directed)
        expect(graph.weighted).toBe(spec.weighted)
        expect(graph.parallelEdges).toBe(spec.parallelEdges)
        expect(graph.selfLoops).toBe(spec.selfLoops)
        expect(edgeTuples(graph)).toStrictEqual(modelEdges(model))

        for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
          const row = model.out[vertex]
          const predecessors = modelPredecessors(model, vertex)

          expect(walked(graph.forEachNeighbor, vertex)).toStrictEqual(row)
          expect(walked(graph.forEachPredecessor, vertex)).toStrictEqual(predecessors)
          expect([...graph.neighbors(vertex)]).toStrictEqual(row.map(([neighbor]) => neighbor))
          expect(graph.outDegree(vertex)).toBe(row.length)
          expect(graph.inDegree(vertex)).toBe(predecessors.length)

          for (let other = 0; other < model.vertexCount; other += 1) {
            expect(graph.hasEdge(vertex, other)).toBe(row.some(([neighbor]) => neighbor === other))
          }
        }
      }),
    )
  })
})

describe('__GRAPH_LAYOUTS', () => {
  it('rebuilds any graph as any other kind with equal edges() columns', () => {
    fc.assert(
      fc.property(graphSpecArbitrary(), (spec) => {
        for (const [from, create] of factories) {
          if (!supports(from, spec)) {
            continue
          }

          const original = build(create, spec)

          for (const [to, rebuild] of factories) {
            if (!supports(to, spec)) {
              continue
            }

            const copy = rebuild({ ...spec, edges: original.edges() })

            expect(copy.kind).toBe(to)
            expect(copy.edges()).toStrictEqual(original.edges())
            expect(__GRAPH_LAYOUTS[to]).toBe<unknown>(rebuild)
          }
        }
      }),
    )
  })
})

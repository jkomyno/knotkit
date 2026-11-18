import { describe, expect, expectTypeOf, it } from 'vitest'
import * as entrypoint from 'src'
import {
  type AdjacencyMatrixGraph,
  type CompressedSparseRowGraph,
  GRAPH_KINDS,
  GRAPH_LAYOUTS,
  type Graph,
  type GraphKind,
  type MutableGraph,
} from 'src'
import { factories } from './helpers/harness'

/** Grow `graph` by one vertex when `kind` says it can, checking the narrowed type on both branches. */
function grow(graph: Graph): number {
  if (graph.kind !== 'adjacency-list') {
    expectTypeOf(graph).toEqualTypeOf<CompressedSparseRowGraph | AdjacencyMatrixGraph>()
    return -1
  }

  expectTypeOf(graph).toEqualTypeOf<MutableGraph>()
  return graph.addVertex()
}

describe('GRAPH_LAYOUTS', () => {
  it('is keyed by exactly the declared kinds, compressed sparse rows first', () => {
    expect(Object.keys(GRAPH_LAYOUTS)).toStrictEqual([...GRAPH_KINDS])
    expect(GRAPH_KINDS[0]).toBe('compressed-sparse-row')
  })

  it('constructs the kind each row is keyed by', () => {
    for (const [kind, create] of factories) {
      expect(create({ vertexCount: 0, directed: false, weighted: false }).kind).toBe(kind)
    }
  })

  it('is frozen, as the kinds array is', () => {
    expect(Object.isFrozen(GRAPH_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(GRAPH_KINDS)).toBe(true)
  })

  it('keeps every factory return type, so a literal key keeps the mutators', () => {
    expectTypeOf(GRAPH_LAYOUTS['compressed-sparse-row']).returns.toEqualTypeOf<CompressedSparseRowGraph>()
    expectTypeOf(GRAPH_LAYOUTS['adjacency-list']).returns.toEqualTypeOf<MutableGraph>()
    expectTypeOf(GRAPH_LAYOUTS['adjacency-matrix']).returns.toEqualTypeOf<AdjacencyMatrixGraph>()
    expectTypeOf(GRAPH_LAYOUTS['compressed-sparse-row']).returns.not.toHaveProperty('addVertex')

    const graph = GRAPH_LAYOUTS['adjacency-list']({ vertexCount: 1, directed: false, weighted: false })
    expect(graph.addVertex()).toBe(1)
  })

  it('narrows a graph to its layout by kind', () => {
    expectTypeOf<Graph['kind']>().toEqualTypeOf<GraphKind>()
    expect(
      factories.map(([, create]) => grow(create({ vertexCount: 1, directed: false, weighted: false }))),
    ).toStrictEqual(GRAPH_KINDS.map((kind) => (kind === 'adjacency-list' ? 1 : -1)))
  })

  it('exports no unqualified factory alias', () => {
    expect('graph' in entrypoint).toBe(false)
    expect('createGraph' in entrypoint).toBe(false)
    expect(Object.keys(GRAPH_LAYOUTS)).toHaveLength(3)
  })
})

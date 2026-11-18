import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { GRAPH_MAX_VERTEX_COUNT, type GraphEdgeTuple, type GraphOptions, compressedSparseRowGraph } from 'src'
import {
  captureError,
  factories,
  graphSpecArbitrary,
  invalidInput,
  modelOf,
  modelPredecessors,
  refusingInt32Arrays,
  supports,
  walked,
} from './helpers/harness'

describe.each(factories)('%s construction', (kind, create) => {
  it('stores an undirected edge once, whichever way round it was given', () => {
    const graph = create({
      vertexCount: 4,
      directed: false,
      weighted: false,
      edges: [
        [0, 2],
        [0, 1],
        [1, 0],
        [2, 3],
      ],
    })

    expect(graph.edgeCount).toBe(3)
    expect([...graph.neighbors(0)]).toStrictEqual([1, 2])
    expect(graph.outDegree(1)).toBe(1)
    expect(graph.edges()).toStrictEqual({
      sources: Int32Array.of(0, 0, 2),
      targets: Int32Array.of(1, 2, 3),
      weights: undefined,
    })
  })

  it('accepts the columns edges() returns as well as tuples', () => {
    const original = create({
      vertexCount: 3,
      directed: true,
      weighted: true,
      edges: [
        [2, 0, 1.5],
        [0, 1, -2],
      ],
    })
    const copy = create({ vertexCount: 3, directed: true, weighted: true, edges: original.edges() })

    expect(copy.edges()).toStrictEqual({
      sources: Int32Array.of(0, 2),
      targets: Int32Array.of(1, 0),
      weights: Float64Array.of(-2, 1.5),
    })
  })

  it('treats a repeated edge with the same weight as a no-op and a different weight as a parallel edge', () => {
    const same = create({
      vertexCount: 2,
      directed: false,
      weighted: true,
      edges: [
        [0, 1, 4],
        [1, 0, 4],
      ],
    })
    expect(same.edgeCount).toBe(1)

    expect(
      captureError(() =>
        create({
          vertexCount: 2,
          directed: false,
          weighted: true,
          edges: [
            [0, 1, 4],
            [1, 0, 5],
          ],
        }),
      ),
    ).toEqual(invalidInput('PARALLEL_EDGE'))
  })

  it('rejects an edge that breaks the weight rule of its graph', () => {
    expect(captureError(() => create({ vertexCount: 2, directed: true, weighted: true, edges: [[0, 1]] }))).toEqual(
      invalidInput('MISSING_WEIGHT'),
    )
    expect(captureError(() => create({ vertexCount: 2, directed: true, weighted: false, edges: [[0, 1, 5]] }))).toEqual(
      invalidInput('UNEXPECTED_WEIGHT'),
    )
    for (const weight of [Number.NaN, Infinity, -Infinity]) {
      expect(
        captureError(() => create({ vertexCount: 2, directed: true, weighted: true, edges: [[0, 1, weight]] })),
      ).toEqual(invalidInput('INVALID_WEIGHT'))
    }
  })

  it('rejects a self-loop unless the graph allows them', () => {
    expect(captureError(() => create({ vertexCount: 3, directed: true, weighted: false, edges: [[2, 2]] }))).toEqual(
      invalidInput('SELF_LOOP'),
    )

    const looped = create({ vertexCount: 3, directed: false, weighted: false, selfLoops: true, edges: [[2, 2]] })
    expect([...looped.neighbors(2)]).toStrictEqual([2])
    expect(looped.outDegree(2)).toBe(1)
    expect(looped.edgeCount).toBe(1)
  })

  it('rejects vertex counts and endpoints outside the contract', () => {
    for (const vertexCount of [-1, 1.5, Number.NaN, GRAPH_MAX_VERTEX_COUNT + 1, '3']) {
      expect(
        captureError(() => create({ vertexCount: vertexCount as number, directed: true, weighted: false })),
      ).toEqual(invalidInput('INVALID_VERTEX_COUNT'))
    }

    for (const endpoint of [-1, 3, 0.5]) {
      expect(
        captureError(() => create({ vertexCount: 3, directed: true, weighted: false, edges: [[0, endpoint]] })),
      ).toEqual(invalidInput('INVALID_VERTEX'))
    }
  })

  it('rejects a missing flag instead of reading it as false', () => {
    const options = { vertexCount: 2, weighted: false } as unknown as Parameters<typeof create>[0]
    expect(captureError(() => create(options))).toEqual(invalidInput('INVALID_FLAG'))
  })

  it.each(['parallelEdges', 'selfLoops'])('rejects %s: null instead of reading it as the default', (flag) => {
    const options = { vertexCount: 2, directed: true, weighted: false, [flag]: null } as unknown as GraphOptions
    expect(captureError(() => create(options))).toEqual(invalidInput('INVALID_FLAG'))
  })

  it('accepts a callable iterable of tuples', () => {
    const edges = Object.assign(() => undefined, {
      *[Symbol.iterator](): Generator<GraphEdgeTuple> {
        yield [1, 0]
      },
    })
    expect(create({ vertexCount: 2, directed: true, weighted: false, edges }).hasEdge(1, 0)).toBe(true)
  })

  it('reports a refused allocation while ordering edges as MAX_CAPACITY_EXCEEDED', () => {
    // Three edges already in canonical order: the only length-3 arrays are the ordered output columns.
    const edges: GraphEdgeTuple[] = [
      [0, 1],
      [0, 2],
      [1, 2],
    ]
    for (const parallelEdges of supports(kind, { parallelEdges: true }) ? [false, true] : [false]) {
      const options = { vertexCount: 5, directed: true, weighted: false, parallelEdges, edges }
      expect(
        captureError(() =>
          refusingInt32Arrays(
            (length) => length === 3,
            () => create(options),
          ),
        ),
      ).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
    }
  })

  it('passes through an error the edge iterable itself throws', () => {
    const failure = new RangeError('the caller ran out of edges')
    const edges = {
      *[Symbol.iterator](): Generator<GraphEdgeTuple> {
        yield [0, 1]
        throw failure
      },
    }
    expect(captureError(() => create({ vertexCount: 2, directed: true, weighted: false, edges }))).toBe(failure)
  })

  it('rejects a malformed edge tuple or unequal columns', () => {
    const tuple = [[0, 1, 2, 3]] as unknown as Array<[number, number]>
    expect(captureError(() => create({ vertexCount: 2, directed: true, weighted: false, edges: tuple }))).toEqual(
      invalidInput('INVALID_EDGE'),
    )
    expect(
      captureError(() =>
        create({
          vertexCount: 2,
          directed: true,
          weighted: false,
          edges: { sources: Int32Array.of(0, 1), targets: Int32Array.of(1), weights: undefined },
        }),
      ),
    ).toEqual(invalidInput('INVALID_EDGE'))
  })

  it('fails with the error an edge-by-edge build would meet first', () => {
    // The third edge repeats the first with a new weight before the fourth names a missing vertex.
    const edges: Array<[number, number, number]> = [
      [0, 1, 1],
      [1, 2, 1],
      [0, 1, 2],
      [0, 9, 1],
    ]
    expect(captureError(() => create({ vertexCount: 3, directed: true, weighted: true, edges }))).toEqual(
      invalidInput('PARALLEL_EDGE'),
    )
  })

  it('answers hasEdge for any input without throwing', () => {
    const graph = create({ vertexCount: 2, directed: true, weighted: false, edges: [[0, 1]] })
    expect(graph.hasEdge(0, 1)).toBe(true)
    expect(graph.hasEdge(1, 0)).toBe(false)
    for (const probe of [-1, 2, 0.5, Number.NaN]) {
      expect(graph.hasEdge(probe, 1)).toBe(false)
      expect(graph.hasEdge(0, probe)).toBe(false)
    }
  })

  it('validates the vertex every other read member takes', () => {
    const graph = create({ vertexCount: 2, directed: true, weighted: false })
    for (const read of [
      () => graph.neighbors(2),
      () => graph.outDegree(-1),
      () => graph.inDegree(2),
      () => graph.forEachNeighbor(2, () => {}),
      () => graph.forEachPredecessor(2, () => {}),
    ]) {
      expect(captureError(read)).toEqual(invalidInput('INVALID_VERTEX'))
    }
  })

  it('returns neighbor copies that do not alias storage', () => {
    const graph = create({
      vertexCount: 3,
      directed: true,
      weighted: false,
      edges: [
        [0, 1],
        [0, 2],
      ],
    })
    graph.neighbors(0).fill(0)
    graph.edges().targets.fill(0)
    expect([...graph.neighbors(0)]).toStrictEqual([1, 2])
  })

  it('is a frozen record whose members work destructured', () => {
    const graph = create({ vertexCount: 2, directed: false, weighted: false, edges: [[0, 1]] })
    const { hasEdge, neighbors, edges } = graph

    expect(Object.isFrozen(graph)).toBe(true)
    expect(hasEdge(1, 0)).toBe(true)
    expect([...neighbors(1)]).toStrictEqual([0])
    expect(edges().sources).toStrictEqual(Int32Array.of(0))
  })

  it.runIf(supports(kind, { parallelEdges: true }))('keeps parallel copies in insertion order', () => {
    const graph = create({
      vertexCount: 3,
      directed: false,
      weighted: true,
      parallelEdges: true,
      edges: [
        [1, 0, 5],
        [0, 2, 1],
        [0, 1, 3],
      ],
    })
    const seen: Array<[number, number]> = []
    graph.forEachNeighbor(0, (neighbor, weight) => seen.push([neighbor, weight]))

    expect(seen).toStrictEqual([
      [1, 5],
      [1, 3],
      [2, 1],
    ])
    expect(graph.edgeCount).toBe(3)
  })
})

describe('compressedSparseRowGraph', () => {
  it('builds directed predecessors on first use and keeps answering them', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 3,
      directed: true,
      weighted: false,
      edges: [
        [0, 2],
        [1, 2],
      ],
    })
    expect(graph.outDegree(0)).toBe(1)
    expect(graph.inDegree(2)).toBe(2)
    expect(graph.inDegree(2)).toBe(2)
    const seen: number[] = []
    graph.forEachPredecessor(2, (predecessor) => seen.push(predecessor))
    expect(seen).toStrictEqual([0, 1])
  })

  it('answers directed in-degrees from counts before any predecessor walk, and from the transpose after', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ directed: true }), (spec) => {
        const graph = compressedSparseRowGraph(spec)
        const model = modelOf(spec)
        const inDegrees = (): number[] =>
          Array.from({ length: model.vertexCount }, (_, vertex) => graph.inDegree(vertex))
        const expected = Array.from(
          { length: model.vertexCount },
          (_, vertex) => modelPredecessors(model, vertex).length,
        )

        expect(inDegrees()).toStrictEqual(expected)
        for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
          expect(walked(graph.forEachPredecessor, vertex)).toStrictEqual(modelPredecessors(model, vertex))
        }

        expect(inDegrees()).toStrictEqual(expected)
      }),
    )
  })

  it('holds a multigraph with self-loops, as the minimum spanning tree inputs need', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 2,
      directed: false,
      weighted: true,
      parallelEdges: true,
      selfLoops: true,
      edges: [
        [0, 0, 4],
        [0, 1, 2],
        [1, 0, 2],
      ],
    })

    expect(graph.edgeCount).toBe(3)
    expect([...graph.neighbors(0)]).toStrictEqual([0, 1, 1])
    expect([...graph.neighbors(1)]).toStrictEqual([0, 0])
  })
})

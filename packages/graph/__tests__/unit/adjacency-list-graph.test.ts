import { splitmix32, uniformInt } from '@knotkit/prng'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { type MutableGraph, adjacencyListGraph, breadthFirstSearch, compressedSparseRowGraph } from 'src'
import {
  captureError,
  edgeTuples,
  emptyModel,
  type GraphModel,
  invalidInput,
  modelAddEdge,
  refusingInt32Arrays,
  modelDeleteEdge,
  modelEdges,
  modelAdjacency,
  modelPredecessors,
  walked,
} from './helpers/harness'

type Step =
  | { readonly type: 'addVertex' }
  | { readonly type: 'addEdge'; readonly from: number; readonly to: number; readonly weight: number }
  | { readonly type: 'deleteEdge'; readonly from: number; readonly to: number }

/** The value a member returns, or the code it throws. */
function attempt(run: () => unknown): unknown {
  try {
    return run()
  } catch (error) {
    return (error as { readonly code?: unknown }).code
  }
}

/** Apply one step to the graph and the model, returning the graph's outcome and the model's. */
function applyStep(
  graph: MutableGraph,
  model: GraphModel,
  flags: { readonly weighted: boolean; readonly selfLoops: boolean },
  step: Step,
): [actual: unknown, expected: unknown] {
  if (step.type === 'addVertex') {
    const expected = model.vertexCount
    model.out.push([])
    model.into.push([])
    model.vertexCount += 1
    return [graph.addVertex(), expected]
  }

  const from = step.from % model.vertexCount
  const to = step.to % model.vertexCount
  if (step.type === 'deleteEdge') {
    return [graph.deleteEdge(from, to), modelDeleteEdge(model, from, to)]
  }

  const actual = attempt(() => graph.addEdge(from, to, flags.weighted ? step.weight : undefined))
  if (from === to && !flags.selfLoops) {
    return [actual, 'SELF_LOOP']
  }
  return [actual, modelAddEdge(model, from, to, flags.weighted ? step.weight : 1)]
}

/** Every read member of `graph` against the model, vertex by vertex. */
function expectModel(graph: MutableGraph, model: GraphModel): void {
  expect(graph.vertexCount).toBe(model.vertexCount)
  expect(graph.edgeCount).toBe(model.edgeCount)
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

  const search = breadthFirstSearch(graph, { sources: [0] })
  expect(search).toStrictEqual(breadthFirstSearch(modelAdjacency(model), { sources: [0] }))
}

describe('adjacencyListGraph', () => {
  it('adds, repeats, and deletes an undirected weighted edge', () => {
    const graph = adjacencyListGraph({ vertexCount: 2, directed: false, weighted: true })

    expect(graph.addEdge(0, 1, 2)).toBe(true)
    expect(graph.addEdge(1, 0, 2)).toBe(false)
    expect(captureError(() => graph.addEdge(0, 1, 3))).toEqual(invalidInput('PARALLEL_EDGE'))
    expect(graph.edgeCount).toBe(1)
    expect(graph.deleteEdge(1, 0)).toBe(true)
    expect(graph.hasEdge(0, 1)).toBe(false)
    expect(graph.deleteEdge(1, 0)).toBe(false)
    expect(graph.edgeCount).toBe(0)
  })

  it('adds a vertex as the next id and connects it', () => {
    const graph = adjacencyListGraph({ vertexCount: 2, directed: true, weighted: false })

    expect(graph.addVertex()).toBe(2)
    expect(graph.vertexCount).toBe(3)
    graph.addEdge(2, 0)
    expect([...graph.neighbors(2)]).toStrictEqual([0])
    expect(graph.inDegree(0)).toBe(1)
  })

  it.each([false, true])(
    'stays whole when addVertex cannot allocate, so a retry succeeds (directed: %s)',
    (directed) => {
      // Vertex 1 doubles the per-vertex arrays from one slot to two: three allocations per direction.
      for (let refused = 1; refused <= (directed ? 6 : 3); refused += 1) {
        const graph = adjacencyListGraph({ vertexCount: 1, directed, weighted: false })
        const failure = captureError(() => refusingInt32Arrays((_, ordinal) => ordinal === refused, graph.addVertex))

        expect(failure, `allocation ${refused}`).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
        expect(graph.vertexCount).toBe(1)
        expect(graph.addVertex()).toBe(1)
        expect(graph.outDegree(1)).toBe(0)
        expect(graph.inDegree(1)).toBe(0)
        expect(graph.addEdge(0, 1)).toBe(true)
        expect(graph.hasEdge(0, 1)).toBe(true)
        expect(graph.edgeCount).toBe(1)
        expect([...graph.neighbors(0)]).toStrictEqual([1])
      }
    },
  )

  it('validates mutator arguments as construction does', () => {
    const weighted = adjacencyListGraph({ vertexCount: 2, directed: true, weighted: true })
    const plain = adjacencyListGraph({ vertexCount: 2, directed: true, weighted: false })

    expect(captureError(() => weighted.addEdge(0, 1))).toEqual(invalidInput('MISSING_WEIGHT'))
    expect(captureError(() => weighted.addEdge(0, 1, Number.NaN))).toEqual(invalidInput('INVALID_WEIGHT'))
    expect(captureError(() => plain.addEdge(0, 1, 1))).toEqual(invalidInput('UNEXPECTED_WEIGHT'))
    expect(captureError(() => plain.addEdge(1, 1))).toEqual(invalidInput('SELF_LOOP'))
    expect(captureError(() => plain.addEdge(0, 2))).toEqual(invalidInput('INVALID_VERTEX'))
    expect(captureError(() => plain.deleteEdge(-1, 0))).toEqual(invalidInput('INVALID_VERTEX'))
  })

  it('fails a walk whose visitor mutates the graph', () => {
    const graph = adjacencyListGraph({
      vertexCount: 3,
      directed: true,
      weighted: false,
      edges: [
        [0, 1],
        [0, 2],
        [1, 0],
      ],
    })

    expect(captureError(() => graph.forEachNeighbor(0, () => graph.addEdge(2, 1)))).toEqual(
      invalidInput('MODIFIED_DURING_ITERATION'),
    )
    expect(captureError(() => graph.forEachPredecessor(0, () => graph.deleteEdge(0, 1)))).toEqual(
      invalidInput('MODIFIED_DURING_ITERATION'),
    )
  })

  it('stays equivalent to the model across generated mutation sequences', () => {
    const operation = fc.oneof(
      fc.record({ type: fc.constant('addVertex' as const) }),
      fc.record({
        type: fc.constant('addEdge' as const),
        from: fc.nat(),
        to: fc.nat(),
        weight: fc.integer({ min: -2, max: 4 }),
      }),
      fc.record({ type: fc.constant('deleteEdge' as const), from: fc.nat(), to: fc.nat() }),
    )

    fc.assert(
      fc.property(
        fc.record({
          vertexCount: fc.integer({ min: 1, max: 6 }),
          directed: fc.boolean(),
          weighted: fc.boolean(),
          parallelEdges: fc.boolean(),
          selfLoops: fc.boolean(),
        }),
        fc.array(operation, { maxLength: 40 }),
        (flags, operations) => {
          const graph = adjacencyListGraph(flags)
          const model = emptyModel({ ...flags, edges: [] })

          for (const step of operations) {
            const [actual, expected] = applyStep(graph, model, flags, step)
            expect(actual).toEqual(expected)
            expect(graph.edgeCount).toBe(model.edgeCount)
            expect(edgeTuples(graph)).toStrictEqual(modelEdges(model))
            for (let vertex = 0; vertex < model.vertexCount; vertex += 1) {
              expect(walked(graph.forEachNeighbor, vertex)).toStrictEqual(model.out[vertex])
              expect(walked(graph.forEachPredecessor, vertex)).toStrictEqual(modelPredecessors(model, vertex))
            }
          }

          const rebuilt = compressedSparseRowGraph({ ...flags, vertexCount: graph.vertexCount, edges: graph.edges() })
          expect(rebuilt.edges()).toStrictEqual(graph.edges())
        },
      ),
    )
  })

  it.each([
    { directed: true, weighted: true, parallelEdges: true },
    { directed: true, weighted: false, parallelEdges: false },
    { directed: false, weighted: true, parallelEdges: false },
    { directed: false, weighted: false, parallelEdges: true },
  ])(
    'stays equivalent to the model while rows move and the storage compacts (%o)',
    ({ directed, weighted, parallelEdges }) => {
      // Seeded: a failure replays from the same seed. A hub takes a third of the edges, so its row moves
      // and doubles many times; the deletion phase then leaves most of the storage dead, which compacts it.
      const seed = 0x6a7e
      const random = splitmix32(seed)
      const flags = { vertexCount: 12, directed, weighted, parallelEdges, selfLoops: true }
      const graph = adjacencyListGraph(flags)
      const model = emptyModel({ ...flags, edges: [] })
      const pick = (): number => (uniformInt(random, 3) === 0 ? 0 : uniformInt(random, model.vertexCount))
      const phases: ReadonlyArray<readonly [steps: number, deleteOdds: number]> = [
        [300, 0],
        [300, 9],
        [150, 1],
        [300, 9],
      ]

      let step = 0
      for (const [steps, deleteOdds] of phases) {
        for (let index = 0; index < steps; index += 1) {
          const draw = uniformInt(random, 10)
          const next: Step =
            draw < deleteOdds
              ? { type: 'deleteEdge', from: pick(), to: pick() }
              : step % 97 === 0
                ? { type: 'addVertex' }
                : { type: 'addEdge', from: pick(), to: pick(), weight: uniformInt(random, 4) }
          const [actual, expected] = applyStep(graph, model, flags, next)
          expect(actual, `seed ${seed}, step ${step}`).toEqual(expected)
          if (step % 100 === 0) {
            expectModel(graph, model)
          }
          step += 1
        }

        expectModel(graph, model)
      }
    },
    // A seeded sweep, sized for a shared CI runner rather than for a timeout.
    30_000,
  )

  it('stays equivalent to the model after long runs of additions and then deletions', () => {
    const pair = fc.record({ from: fc.nat(), to: fc.nat(), weight: fc.integer({ min: 0, max: 3 }) })
    fc.assert(
      fc.property(
        fc.record({
          vertexCount: fc.integer({ min: 1, max: 8 }),
          directed: fc.boolean(),
          weighted: fc.boolean(),
          parallelEdges: fc.boolean(),
          selfLoops: fc.boolean(),
        }),
        fc.array(pair, { maxLength: 300 }),
        fc.array(pair, { maxLength: 300 }),
        (flags, additions, deletions) => {
          const graph = adjacencyListGraph(flags)
          const model = emptyModel({ ...flags, edges: [] })
          for (const { from, to, weight } of additions) {
            const [actual, expected] = applyStep(graph, model, flags, { type: 'addEdge', from, to, weight })
            expect(actual).toEqual(expected)
          }

          expectModel(graph, model)
          for (const { from, to } of deletions) {
            const [actual, expected] = applyStep(graph, model, flags, { type: 'deleteEdge', from, to })
            expect(actual).toEqual(expected)
          }

          expectModel(graph, model)
        },
      ),
    )
  })
})

import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import { compressedSparseRowGraph, stronglyConnectedComponents } from '../../src'
import {
  captureError,
  factories,
  graphSpecArbitrary,
  invalidInput,
  modelAdjacency,
  modelOf,
  refusingInt32Arrays,
  supports,
} from './helpers/harness'

describe('stronglyConnectedComponents', () => {
  it.each(factories)('labels cycles and a self-loop in dependency order on %s', (_, create) => {
    const graph = create({
      vertexCount: 5,
      directed: true,
      weighted: true,
      selfLoops: true,
      edges: [
        [2, 3, -5],
        [3, 2, 2],
        [3, 0, 1],
        [0, 1, 1],
        [1, 0, 1],
        [1, 4, 1],
        [4, 4, 1],
      ],
    })

    expect(stronglyConnectedComponents(graph)).toStrictEqual({
      count: 3,
      component: Int32Array.of(1, 1, 0, 0, 2),
    })
  })

  it('labels a deep dependency chain without recursion', () => {
    const vertexCount = 32_768
    const graph = compressedSparseRowGraph({
      vertexCount,
      directed: true,
      weighted: false,
      edges: Array.from({ length: vertexCount - 1 }, (_, vertex) => [vertex, vertex + 1] as const),
    })
    const { count, component } = stronglyConnectedComponents(graph)

    expect(count).toBe(vertexCount)
    expect(component.every((label, vertex) => label === vertex)).toBe(true)
  })

  it('groups vertices the same way when a directed edge has parallel copies', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: 3,
      directed: true,
      weighted: true,
      parallelEdges: true,
      edges: [
        [0, 1, -3],
        [0, 1, 5],
        [1, 0, 2],
        [1, 2, 1],
      ],
    })

    expect(stronglyConnectedComponents(graph)).toStrictEqual({
      count: 2,
      component: Int32Array.of(0, 0, 1),
    })
  })

  it('rejects an undirected adjacency', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 2, directed: false, weighted: false })

    expect(captureError(() => stronglyConnectedComponents(graph))).toEqual(invalidInput('DIRECTED_GRAPH_REQUIRED'))
  })

  it.each([
    ['INVALID_VERTEX', 2, 1],
    ['INVALID_WEIGHT', 0, Infinity],
  ] as const)('reports %s even at a vertex with no incoming edge', (code, neighbor, weight) => {
    const adjacency = {
      vertexCount: 2,
      directed: true,
      forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void) => {
        if (vertex === 1) {
          visit(neighbor, weight)
        }
      },
    }

    expect(captureError(() => stronglyConnectedComponents(adjacency))).toEqual(invalidInput(code))
  })

  it('reports a rejected workspace allocation with a graph error', () => {
    const graph = compressedSparseRowGraph({ vertexCount: 2, directed: true, weighted: false })
    const result = refusingInt32Arrays(
      (length) => length === graph.vertexCount,
      () => captureError(() => stronglyConnectedComponents(graph)),
    )

    expect(result).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
  })

  it('reports a rejected saved neighbor row with a graph error', () => {
    const adjacency = {
      vertexCount: 2,
      directed: true,
      forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void) => {
        if (vertex === 0) {
          visit(1, 1)
        }
      },
    }
    const result = refusingInt32Arrays(
      (length) => length === 1,
      () => captureError(() => stronglyConnectedComponents(adjacency)),
    )

    expect(result).toEqual(invalidInput('MAX_CAPACITY_EXCEEDED'))
  })

  it('matches mutual reachability on every eligible layout and a hand-written adjacency', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ directed: true }), (spec) => {
        const model = modelOf(spec)
        const reached = model.out.map((_, source) => {
          const seen = new Set([source])
          const queue = [source]

          for (let front = 0; front < queue.length; front += 1) {
            for (const [neighbor] of model.out[queue[front]]) {
              if (!seen.has(neighbor)) {
                seen.add(neighbor)
                queue.push(neighbor)
              }
            }
          }

          return seen
        })
        const reference = stronglyConnectedComponents(modelAdjacency(model))
        const { component, count } = reference

        expect(component.length).toBe(spec.vertexCount)
        expect(new Set(component).size).toBe(count)

        for (let from = 0; from < spec.vertexCount; from += 1) {
          expect(component[from]).toBeGreaterThanOrEqual(0)
          expect(component[from]).toBeLessThan(count)

          for (let to = 0; to < spec.vertexCount; to += 1) {
            expect(component[from] === component[to]).toBe(reached[from].has(to) && reached[to].has(from))
          }

          for (const [to] of model.out[from]) {
            expect(component[from]).toBeLessThanOrEqual(component[to])
          }
        }

        for (const [kind, create] of factories) {
          if (supports(kind, spec)) {
            expect(stronglyConnectedComponents(create(spec))).toStrictEqual(reference)
          }
        }
      }),
      { seed: 4861, numRuns: 250 },
    )
  })
})

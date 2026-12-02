import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'
import {
  breadthFirstSearch,
  connectedComponents,
  dijkstra,
  type DijkstraStep,
  floydWarshall,
  type Graph,
  type GraphKind,
  path,
  reaches,
  topologicalOrder,
  transitiveClosure,
} from '../../src'
import {
  build,
  factories,
  type GraphModel,
  graphSpecArbitrary,
  modelAdjacency,
  modelOf,
  supports,
} from './helpers/harness'

function everyLayout(spec: Parameters<typeof build>[1]): Array<[GraphKind, Graph]> {
  return factories.filter(([kind]) => supports(kind, spec)).map(([kind, create]) => [kind, build(create, spec)])
}

function bellmanFord(model: GraphModel, sources: readonly number[], weightOf: (weight: number) => number): number[] {
  const distance = Array.from({ length: model.vertexCount }, () => Infinity)

  for (const source of sources) {
    distance[source] = 0
  }

  for (let round = 0; round < model.vertexCount; round += 1) {
    for (let from = 0; from < model.vertexCount; from += 1) {
      for (const [to, weight] of model.out[from]) {
        if (distance[from] + weightOf(weight) < distance[to]) {
          distance[to] = distance[from] + weightOf(weight)
        }
      }
    }
  }

  return distance
}

function hasCycle(model: GraphModel): boolean {
  const state = new Uint8Array(model.vertexCount)
  const visit = (vertex: number): boolean => {
    state[vertex] = 1

    for (const [next] of model.out[vertex]) {
      if (state[next] === 1 || (state[next] === 0 && visit(next))) {
        return true
      }
    }

    state[vertex] = 2
    return false
  }

  return Array.from({ length: model.vertexCount }, (_, vertex) => vertex).some(
    (vertex) => state[vertex] === 0 && visit(vertex),
  )
}

function respectsEdges(model: GraphModel, order: Int32Array): boolean {
  const position = new Map(Array.from(order, (vertex, index) => [vertex, index]))

  if (position.size !== model.vertexCount) {
    return false
  }

  return model.out.every((row, from) => row.every(([to]) => position.get(from)! < position.get(to)!))
}

function isCycle(model: GraphModel, cycle: Int32Array): boolean {
  const vertices = Array.from(cycle)

  return (
    vertices.length > 0 &&
    new Set(vertices).size === vertices.length &&
    vertices.every((vertex, index) =>
      model.out[vertex].some(([next]) => next === vertices[(index + 1) % vertices.length]),
    )
  )
}

function unionFindRoots(model: GraphModel): number[] {
  const parent = Array.from({ length: model.vertexCount }, (_, vertex) => vertex)
  const find = (vertex: number): number =>
    parent[vertex] === vertex ? vertex : (parent[vertex] = find(parent[vertex]))

  for (let from = 0; from < model.vertexCount; from += 1) {
    for (const [to] of model.out[from]) {
      parent[find(from)] = find(to)
    }
  }

  return parent.map((_, vertex) => find(vertex))
}

const sourcesArbitrary = fc.array(fc.nat(), { maxLength: 3 })

describe('breadthFirstSearch', () => {
  it('matches brute-force hop counts with valid parents, identically on every layout and a hand-written adjacency', () => {
    fc.assert(
      fc.property(graphSpecArbitrary(), sourcesArbitrary, (spec, rawSources) => {
        const model = modelOf(spec)
        const sources = spec.vertexCount === 0 ? [] : rawSources.map((source) => source % spec.vertexCount)
        const reference = breadthFirstSearch(modelAdjacency(model), { sources })
        const hops = bellmanFord(model, sources, () => 1)

        expect(Array.from(reference.distance)).toStrictEqual(hops.map((value) => (value === Infinity ? -1 : value)))

        for (let vertex = 0; vertex < spec.vertexCount; vertex += 1) {
          const parent = reference.parent[vertex]

          if (parent === -1) {
            continue
          }

          expect(model.out[parent].some(([neighbor]) => neighbor === vertex)).toBe(true)
          expect(reference.distance[parent] + 1).toBe(reference.distance[vertex])
          expect(path(reference, vertex)?.length).toBe(reference.distance[vertex] + 1)
        }

        for (const [, graph] of everyLayout(spec)) {
          expect(breadthFirstSearch(graph, { sources })).toStrictEqual(reference)
        }
      }),
    )
  })
})

describe('dijkstra', () => {
  it('matches Bellman-Ford distances with valid parents, identically on every layout and a hand-written adjacency', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ minWeight: 0 }), sourcesArbitrary, (spec, rawSources) => {
        const model = modelOf(spec)
        const sources = spec.vertexCount === 0 ? [] : rawSources.map((source) => source % spec.vertexCount)
        const reference = dijkstra(modelAdjacency(model), { sources })

        expect(Array.from(reference.distance)).toStrictEqual(bellmanFord(model, sources, (weight) => weight))

        for (let vertex = 0; vertex < spec.vertexCount; vertex += 1) {
          const parent = reference.parent[vertex]

          if (parent === -1) {
            continue
          }

          const viaParent = model.out[parent].some(
            ([neighbor, weight]) =>
              neighbor === vertex && reference.distance[parent] + weight === reference.distance[vertex],
          )

          expect(viaParent).toBe(true)
        }

        for (const [, graph] of everyLayout(spec)) {
          expect(dijkstra(graph, { sources })).toStrictEqual(reference)
        }
      }),
    )
  })
})

describe('dijkstra trace', () => {
  it('leaves the result unchanged, settles in non-decreasing distance, and records only real improvements', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ minWeight: 0 }), sourcesArbitrary, (spec, rawSources) => {
        const model = modelOf(spec)
        const sources = spec.vertexCount === 0 ? [] : rawSources.map((source) => source % spec.vertexCount)
        const adjacency = modelAdjacency(model)
        const trace: DijkstraStep[] = []
        const result = dijkstra(adjacency, { sources, trace })

        expect(result).toStrictEqual(dijkstra(adjacency, { sources }))

        const best = new Map<number, number>(sources.map((source) => [source, 0]))
        const violations: string[] = []

        let last = 0

        for (const step of trace) {
          if (step.kind === 'settle') {
            if (step.distance < last || step.distance !== best.get(step.vertex)) {
              violations.push(`settle ${step.vertex}`)
            }

            last = step.distance
          } else if (step.improved) {
            if (!(step.distance < (best.get(step.to) ?? Infinity))) {
              violations.push(`improvement ${step.from}->${step.to}`)
            }

            best.set(step.to, step.distance)
          } else if (step.distance < (best.get(step.to) ?? Infinity)) {
            violations.push(`missed improvement ${step.from}->${step.to}`)
          }
        }

        expect(violations).toStrictEqual([])

        for (let vertex = 0; vertex < spec.vertexCount; vertex += 1) {
          expect(best.get(vertex) ?? Infinity).toBe(result.distance[vertex])
        }
      }),
    )
  })
})

describe('topologicalOrder', () => {
  it('returns an order every edge respects, or a real cycle, identically on every layout', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ directed: true }), (spec) => {
        const model = modelOf(spec)
        const reference = topologicalOrder(modelAdjacency(model))

        expect(reference.acyclic).toBe(!hasCycle(model))
        expect(reference.acyclic ? respectsEdges(model, reference.order) : isCycle(model, reference.cycle)).toBe(true)

        for (const [, graph] of everyLayout(spec)) {
          expect(topologicalOrder(graph)).toStrictEqual(reference)
        }
      }),
    )
  })
})

describe('connectedComponents', () => {
  it('partitions vertices as a union-find does, labelled by smallest vertex, identically on every layout', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ directed: false }), (spec) => {
        const model = modelOf(spec)
        const reference = connectedComponents(modelAdjacency(model))
        const roots = unionFindRoots(model)

        expect(reference.count).toBe(new Set(roots).size)
        const firstLabel = new Map<number, number>()

        for (let vertex = 0; vertex < spec.vertexCount; vertex += 1) {
          if (!firstLabel.has(roots[vertex])) {
            firstLabel.set(roots[vertex], firstLabel.size)
          }

          expect(reference.component[vertex]).toBe<unknown>(firstLabel.get(roots[vertex]))
        }

        for (const [, graph] of everyLayout(spec)) {
          expect(connectedComponents(graph)).toStrictEqual(reference)
        }
      }),
    )
  })
})

function onNegativeCycle(model: GraphModel, vertex: number): boolean {
  const onPath = new Set([vertex])
  const walk = (from: number, total: number): boolean =>
    model.out[from].some(([to, weight]) => {
      if (to === vertex) {
        return total + weight < 0
      }

      if (onPath.has(to)) {
        return false
      }

      onPath.add(to)
      const found = walk(to, total + weight)

      onPath.delete(to)
      return found
    })

  return walk(vertex, 0)
}

describe('floydWarshall', () => {
  it('reports a negative cycle exactly when one exists, naming a vertex on it, on every layout', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ minWeight: -1, maxWeight: 2, maxVertices: 6, maxEdges: 12 }), (spec) => {
        const model = modelOf(spec)
        const cyclic = Array.from({ length: spec.vertexCount }, (_, vertex) => onNegativeCycle(model, vertex))

        for (const [, graph] of everyLayout(spec)) {
          const result = floydWarshall(graph)

          expect(result.negativeCycle).toBe(cyclic.includes(true))
          expect(!result.negativeCycle || cyclic[result.vertex]).toBe(true)
        }
      }),
    )
  })

  it('matches Bellman-Ford from every source on non-negative weights, identically on every layout', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ minWeight: 0, maxVertices: 7 }), (spec) => {
        const model = modelOf(spec)
        const expected = Array.from({ length: spec.vertexCount }, (_, source) =>
          bellmanFord(model, [source], (weight) => weight),
        ).flat()

        for (const [, graph] of everyLayout(spec)) {
          expect(floydWarshall(graph)).toStrictEqual({ negativeCycle: false, distance: Float64Array.from(expected) })
        }
      }),
    )
  })
})

describe('transitiveClosure', () => {
  it('matches a search from the neighbors of every vertex, identically on every layout and a hand-written adjacency', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ maxVertices: 40, maxEdges: 60 }), (spec) => {
        const model = modelOf(spec)
        const reference = transitiveClosure(modelAdjacency(model))

        for (let from = 0; from < spec.vertexCount; from += 1) {
          const hops = bellmanFord(
            model,
            model.out[from].map(([to]) => to),
            () => 1,
          )

          for (let to = 0; to < spec.vertexCount; to += 1) {
            expect(reaches(reference, from, to)).toBe(hops[to] !== Infinity)
          }
        }

        for (const [, graph] of everyLayout(spec)) {
          expect(transitiveClosure(graph)).toStrictEqual(reference)
        }
      }),
    )
  })
})

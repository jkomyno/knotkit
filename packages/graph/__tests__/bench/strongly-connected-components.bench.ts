import { expect, test } from 'bun:test'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import {
  compressedSparseRowGraph,
  type Graph,
  type GraphEdgeTuple,
  stronglyConnectedComponents,
  type StronglyConnectedComponentsResult,
} from '../../src'

const benchmark = benchmarkTest(test)
const sink = benchmarkSink()

function kosaraju(graph: Graph): StronglyConnectedComponentsResult {
  const { vertexCount } = graph
  const visited = new Uint8Array(vertexCount)
  const finished: number[] = []

  for (let root = 0; root < vertexCount; root += 1) {
    if (visited[root]) {
      continue
    }

    const stack = [{ vertex: root, row: graph.neighbors(root), next: 0 }]

    visited[root] = 1

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]

      if (frame.next === frame.row.length) {
        finished.push(frame.vertex)
        stack.pop()
        continue
      }

      const neighbor = frame.row[frame.next++]

      if (!visited[neighbor]) {
        visited[neighbor] = 1
        stack.push({ vertex: neighbor, row: graph.neighbors(neighbor), next: 0 })
      }
    }
  }

  const component = new Int32Array(vertexCount).fill(-1)
  const pending: number[] = []

  let count = 0
  const discover = (vertex: number): void => {
    if (component[vertex] === -1) {
      component[vertex] = count
      pending.push(vertex)
    }
  }

  for (let index = finished.length - 1; index >= 0; index -= 1) {
    const root = finished[index]

    if (component[root] !== -1) {
      continue
    }

    discover(root)

    while (pending.length > 0) {
      graph.forEachPredecessor(pending.pop()!, discover)
    }

    count += 1
  }

  return { count, component }
}

for (const vertexCount of [1_024, 16_384]) {
  const groupSize = 16
  const edges: GraphEdgeTuple[] = []

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const first = vertex - (vertex % groupSize)

    edges.push([vertex, first + ((vertex + 1) % groupSize)], [vertex, first + ((vertex + 5) % groupSize)])

    if (vertex + groupSize < vertexCount) {
      edges.push([vertex, vertex + groupSize])
    }
  }

  const graph = compressedSparseRowGraph({ vertexCount, directed: true, weighted: false, edges })

  benchmark(
    `stronglyConnectedComponents (vertices = ${vertexCount}, modules per group = ${groupSize})`,
    async ({ bench }) => {
      const expected = {
        count: vertexCount / groupSize,
        component: Int32Array.from({ length: vertexCount }, (_, vertex) => Math.floor(vertex / groupSize)),
      }

      expect(kosaraju(graph)).toEqual(expected)
      expect(stronglyConnectedComponents(graph)).toEqual(expected)

      await bench.compare(
        bench('iterative Tarjan', () => {
          const result = stronglyConnectedComponents(graph)

          sink[0] = result.count + result.component[vertexCount - 1]
        }),
        bench('two-pass Kosaraju, transpose prepared', () => {
          const result = kosaraju(graph)

          sink[0] = result.count + result.component[vertexCount - 1]
        }),
        { iterations: 40, time: 0, warmupIterations: 10, warmupTime: 0 },
      )
    },
  )
}

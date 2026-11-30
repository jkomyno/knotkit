import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { parseGraph } from 'src'

const graphArb = fc
  .integer({ min: 1, max: 12 })
  .chain((vertexCount) =>
    fc.tuple(
      fc.constant(vertexCount),
      fc.array(
        fc.tuple(
          fc.integer({ min: 1, max: vertexCount }),
          fc.integer({ min: 1, max: vertexCount }),
          fc.integer({ min: -10_000, max: 10_000 }),
        ),
        { maxLength: 20 },
      ),
    ),
  )

function serialize(vertexCount: number, edges: readonly (readonly [number, number, number])[]): string {
  return `${vertexCount} ${edges.length}\n${edges.map(([u, v, w]) => `${u} ${v} ${w}`).join('\n')}\n`
}

function sameNumbers(actual: Int32Array, expected: readonly number[]): boolean {
  return actual.length === expected.length && expected.every((value, index) => actual[index] === value)
}

describe('parseGraph properties', () => {
  test('round-trips an edge list through the upstream text format', () => {
    fc.assert(
      fc.property(graphArb, ([vertexCount, edges]) => {
        const graph = parseGraph(serialize(vertexCount, edges))

        return (
          graph.vertexCount === vertexCount &&
          graph.edgeCount === edges.length &&
          sameNumbers(
            graph.edgeU,
            edges.map(([u]) => u - 1),
          ) &&
          sameNumbers(
            graph.edgeV,
            edges.map(([, v]) => v - 1),
          ) &&
          sameNumbers(
            graph.edgeW,
            edges.map(([, , w]) => w),
          ) &&
          graph.offsets[vertexCount] === 2 * edges.length
        )
      }),
    )
  })

  test('places every edge in both endpoints CSR rows', () => {
    fc.assert(
      fc.property(graphArb, ([vertexCount, edges]) => {
        const graph = parseGraph(serialize(vertexCount, edges))
        const rows = Array.from({ length: vertexCount }, (_unused, vertex) => {
          const row: [number, number][] = []

          for (let slot = graph.offsets[vertex]; slot < graph.offsets[vertex + 1]; slot += 1) {
            row.push([graph.targets[slot], graph.weights[slot]])
          }

          return row
        })
        const take = (vertex: number, target: number, weight: number): boolean => {
          const index = rows[vertex].findIndex(([t, w]) => t === target && w === weight)

          if (index === -1) {
            return false
          }

          rows[vertex].splice(index, 1)
          return true
        }

        for (let edge = 0; edge < graph.edgeCount; edge += 1) {
          const u = graph.edgeU[edge]
          const v = graph.edgeV[edge]
          const weight = graph.edgeW[edge]

          if (!take(u, v, weight) || !take(v, u, weight)) {
            return false
          }
        }

        return rows.every((row) => row.length === 0)
      }),
    )
  })

  test('keeps offsets non-decreasing and bounded by twice the edge count', () => {
    fc.assert(
      fc.property(graphArb, ([vertexCount, edges]) => {
        const graph = parseGraph(serialize(vertexCount, edges))

        if (graph.offsets.length !== vertexCount + 1 || graph.offsets[0] !== 0) {
          return false
        }

        for (let vertex = 0; vertex < vertexCount; vertex += 1) {
          if (graph.offsets[vertex + 1] < graph.offsets[vertex]) {
            return false
          }
        }

        return graph.offsets[vertexCount] === 2 * edges.length
      }),
    )
  })
})

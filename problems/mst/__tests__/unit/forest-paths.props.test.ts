import fc from 'fast-check'
import { describe, test } from 'bun:test'
import { edgeOrder } from 'src/internal/edge-order'
import { EMPTY_PATH, NO_PATH, forestPathMaxima } from 'src/internal/forest-paths'

const forestArb = fc.integer({ min: 1, max: 40 }).chain((vertexCount) =>
  fc.record({
    vertexCount: fc.constant(vertexCount),
    parents: fc.tuple(
      ...Array.from({ length: vertexCount }, (_vertex, index) => fc.integer({ min: -1, max: Math.max(-1, index - 1) })),
    ),
    weights: fc.array(fc.integer({ min: -20, max: 20 }), { minLength: vertexCount, maxLength: vertexCount }),
    queries: fc.array(fc.tuple(fc.nat({ max: vertexCount - 1 }), fc.nat({ max: vertexCount - 1 })), { maxLength: 30 }),
  }),
)

function ancestors(parents: readonly number[], vertex: number): number[] {
  const path = [vertex]

  while (parents[path[path.length - 1]] !== -1) {
    path.push(parents[path[path.length - 1]])
  }

  return path
}

describe('forestPathMaxima', () => {
  test('matches the heaviest edge found by walking the forest path', () => {
    fc.assert(
      fc.property(forestArb, ({ vertexCount, parents, weights, queries }) => {
        const children = parents.flatMap((parent, child) => (parent === -1 ? [] : [[parent, child] as const]))
        const edgeU = Int32Array.from(children, ([parent]) => parent)
        const edgeV = Int32Array.from(children, ([, child]) => child)
        const edgeId = Int32Array.from(children, (_edge, index) => index)
        const order = edgeOrder(Int32Array.from(children, ([, child]) => weights[child]))
        const reference = (from: number, to: number): number => {
          const left = ancestors(parents, from)
          const right = ancestors(parents, to)

          if (from === to) {
            return EMPTY_PATH
          }

          if (left[left.length - 1] !== right[right.length - 1]) {
            return NO_PATH
          }

          const meet = left.find((vertex) => right.includes(vertex))!
          const climbed = [...left.slice(0, left.indexOf(meet)), ...right.slice(0, right.indexOf(meet))]
          const edges = climbed.map((vertex) => children.findIndex(([, child]) => child === vertex))

          return edges.reduce((heaviest, edge) => (order.before(heaviest, edge) ? edge : heaviest))
        }
        const answers = forestPathMaxima(
          vertexCount,
          edgeU,
          edgeV,
          edgeId,
          edgeId.length === 0 ? [] : [...edgeId],
          Int32Array.from(queries, ([from]) => from),
          Int32Array.from(queries, ([, to]) => to),
          order,
        )

        return queries.every(([from, to], index) => answers[index] === reference(from, to))
      }),
    )
  })
})

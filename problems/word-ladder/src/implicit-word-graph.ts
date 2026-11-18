import type { Adjacency } from '@knotkit/graph'
import type { WordDictionary } from './dictionary'
import { wildcardBuckets } from './internal/buckets'
import { assertDictionary, assertVertex } from './internal/validation'
import type { WordGraph } from './word-graph'

/**
 * The word graph over an `Adjacency` that stores no edge: a row is generated
 * on demand from the wildcard index in `./internal/buckets`.
 *
 * Vertex `i` is `dictionary.words[i]`. The build files every word under its
 * masked keys, which costs one 32-bit id per word per position and no edge
 * list. Every later question pays for the generation instead: one row is the
 * merge of `wordLength` buckets, so a neighbor walk reads five sorted lists and
 * skips the vertex itself, arriving in ascending order the way every
 * representation does.
 *
 * Memory is `O(n · wordLength)` for the index. A row walk costs `O((degree + 1)
 * · wordLength)` comparisons: `wordLength` per neighbor, plus one closing pass
 * over the cursors that a word with no neighbor pays as well. That is the price
 * of not storing the row, and it makes a walk of every row `O((n + m) ·
 * wordLength)`.
 *
 * @throws {WordLadderInvalidInputError} With code `INVALID_DICTIONARY` when
 * `dictionary` breaks a {@link WordDictionary} invariant, and `INVALID_VERTEX` from
 * `adjacency.forEachNeighbor` for a vertex outside `0 … size - 1`.
 *
 * @example
 * ```ts
 * const graph = implicitWordGraph(parseWords('cat\ncot\ndog\n'))
 * const neighbors: number[] = []
 * graph.adjacency.forEachNeighbor(0, (neighbor) => neighbors.push(neighbor)) // [1]
 * ```
 */
export function implicitWordGraph(dictionary: WordDictionary): WordGraph {
  const { size, wordLength } = assertDictionary(dictionary, 'implicitWordGraph')
  const { rows, rowOf } = wildcardBuckets(dictionary)

  const adjacency: Adjacency = Object.freeze({
    vertexCount: size,
    directed: false,
    forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void): void => {
      assertVertex(vertex, size, 'implicitWordGraph.forEachNeighbor')

      // One row per position, and one cursor into each. Two small arrays per
      // call rather than mutable state in the closure, so a visitor may call
      // back into this graph without corrupting the row it is being handed.
      const near: Int32Array[] = []
      const cursor = new Int32Array(wordLength)

      for (let position = 0; position < wordLength; position += 1) {
        near.push(rows[rowOf[vertex * wordLength + position]])
      }

      for (;;) {
        let best = -1
        let bestPosition = -1

        for (let position = 0; position < wordLength; position += 1) {
          const row = near[position]

          // A vertex is filed in its own bucket at every position, and a vertex
          // is not its own neighbor.
          if (row[cursor[position]] === vertex) cursor[position] += 1

          const index = cursor[position]

          if (index >= row.length) continue

          const candidate = row[index]

          if (best === -1 || candidate < best) {
            best = candidate
            bestPosition = position
          }
        }

        if (bestPosition === -1) return

        cursor[bestPosition] += 1
        visit(best, 1)
      }
    },
  })

  return Object.freeze({ kind: 'implicit' as const, dictionary, adjacency })
}

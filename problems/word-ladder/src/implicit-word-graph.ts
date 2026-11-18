import type { Adjacency } from '@knotkit/graph'
import type { WordDictionary } from './dictionary'
import { wordBuckets } from './injectables'
import { assertDictionary, assertVertex } from './internal/validation'
import type { WordGraph } from './word-graph'

/**
 * The word graph over an `Adjacency` that stores no edge: a row is generated
 * on demand from the wildcard index in `./internal/buckets`.
 *
 * Vertex `i` is `dictionary.words[i]`. Each word contributes one wildcard key per letter.
 * A neighbor walk merges those posting lists in ascending ID order and skips the vertex itself.
 *
 * The index uses `O(n · wordLength)` space. Each row walk uses `O(wordLength)` independent
 * cursor space and `O((degree + 1) · wordLength)` comparisons.
 *
 * @throws {WordLadderInvalidInputError} With `INVALID_DICTIONARY` for a malformed dictionary,
 * `MAX_CAPACITY_EXCEEDED` when the wildcard key table exceeds capacity, or `INVALID_VERTEX`
 * from `adjacency.forEachNeighbor` for a vertex outside `0 … size - 1`.
 * @throws {InvertedIndexInvalidInputError} With `MAX_CAPACITY_EXCEEDED` when its postings exceed capacity.
 *
 * @example
 * ```ts
 * const graph = implicitWordGraph(parseWords('cat\ncot\ndog\n'))
 * const neighbors: number[] = []
 * graph.adjacency.forEachNeighbor(0, (neighbor) => neighbors.push(neighbor)) // [1]
 * ```
 */
export function implicitWordGraph(dictionary: WordDictionary): WordGraph {
  const { size } = assertDictionary(dictionary, 'implicitWordGraph')
  const buckets = wordBuckets(dictionary)

  const adjacency: Adjacency = Object.freeze({
    vertexCount: size,
    directed: false,
    forEachNeighbor: (vertex: number, visit: (neighbor: number, weight: number) => void): void => {
      assertVertex(vertex, size, 'implicitWordGraph.forEachNeighbor')

      buckets.forEachNeighbor(vertex, visit)
    },
  })

  return Object.freeze({ kind: 'implicit' as const, dictionary, adjacency })
}

import { GRAPH_LAYOUTS, type GraphKind, type GraphOptions } from '@knotkit/graph'
import type { WordDictionary } from './dictionary'
import { wildcardBuckets } from './internal/buckets'
import type { WordGraphFactory } from './injection'
import type { WordGraph } from './word-graph'

/**
 * The only module in this package that names a concrete knotkit layout. The
 * rest of the package depends on `Adjacency` and the algorithms alone.
 *
 * The three stored representations are `@knotkit/graph`'s own layouts, built
 * from the same edges an implicit row walk generates, so a benchmark row
 * changes the storage and nothing else. The implicit representation itself is
 * written in `./implicit-word-graph` rather than there, because a graph nobody
 * stores is this problem's point.
 */

/**
 * Every edge once, as the parallel columns `@knotkit/graph` accepts.
 *
 * A word is filed under one key per position, so an edge is seen twice, once
 * from each end, and a neighbor is kept only when its id is larger. That yields
 * each pair once with `source < target` and no self-edge.
 */
function wordEdges(dictionary: WordDictionary): { sources: Int32Array; targets: Int32Array } {
  const { size, wordLength } = dictionary
  const { rows, rowOf } = wildcardBuckets(dictionary)
  const sources: number[] = []
  const targets: number[] = []

  for (let vertex = 0; vertex < size; vertex += 1) {
    for (let position = 0; position < wordLength; position += 1) {
      const row = rows[rowOf[vertex * wordLength + position]]

      for (let index = 0; index < row.length; index += 1) {
        const neighbor = row[index]

        if (neighbor > vertex) {
          sources.push(vertex)
          targets.push(neighbor)
        }
      }
    }
  }

  return { sources: Int32Array.from(sources), targets: Int32Array.from(targets) }
}

/** Build one stored layout over the dictionary's edges. Every stored representation starts here. */
function storedWordGraph(kind: GraphKind, dictionary: WordDictionary): WordGraph {
  const { sources, targets } = wordEdges(dictionary)
  const options: GraphOptions = {
    vertexCount: dictionary.size,
    directed: false,
    weighted: false,
    edges: { sources, targets, weights: undefined },
  }

  return Object.freeze({ kind, dictionary, adjacency: GRAPH_LAYOUTS[kind](options) })
}

/**
 * The word graph as `@knotkit/graph`'s compressed sparse row layout, built from
 * the dictionary's edges.
 *
 * `O(n + m)` time and one `Int32Array` pair, after the shared edge pass.
 */
export const compressedSparseRowWordGraph: WordGraphFactory = (dictionary: WordDictionary): WordGraph =>
  storedWordGraph('compressed-sparse-row', dictionary)

/**
 * The word graph as `@knotkit/graph`'s adjacency list layout, built from the
 * dictionary's edges.
 *
 * The only mutable layout of the three. Nothing here mutates it, so it is a
 * plain storage comparison against the other two.
 */
export const adjacencyListWordGraph: WordGraphFactory = (dictionary: WordDictionary): WordGraph =>
  storedWordGraph('adjacency-list', dictionary)

/**
 * The word graph as `@knotkit/graph`'s adjacency matrix layout, built from the
 * dictionary's edges.
 *
 * One bit per vertex pair, so 5,757 words fit: the layout refuses a graph whose
 * matrix would pass 256 MiB, which here is 4.1 MB.
 */
export const adjacencyMatrixWordGraph: WordGraphFactory = (dictionary: WordDictionary): WordGraph =>
  storedWordGraph('adjacency-matrix', dictionary)

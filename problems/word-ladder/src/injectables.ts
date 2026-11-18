import { GRAPH_LAYOUTS, type GraphEdgeTuple, type GraphKind } from '@knotkit/graph'
import type { WordDictionary } from './dictionary'
import { wildcardBuckets } from './internal/buckets'
import { assertDictionary } from './internal/validation'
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
 * Every edge once, generated straight from the wildcard buckets.
 *
 * Two distinct words one letter apart share exactly one bucket, the one that
 * masks the letter they differ in, and two words further apart share none, so
 * each pair of a bucket's members is one edge and no edge is in two buckets.
 * Members are in ascending id, so each pair arrives with `from < to` and no
 * self-edge.
 *
 * A generator, so nothing runs until a layout starts reading: a layout that
 * refuses the graph from its vertex count alone, as the matrix does past
 * `GRAPH_MAX_MATRIX_BYTES`, never builds the index, and an accepted one copies
 * each edge into its own staging once, with no intermediate columns here.
 */
function* wordEdges(dictionary: WordDictionary): Generator<GraphEdgeTuple, void, undefined> {
  const { rows } = wildcardBuckets(dictionary)

  for (const row of rows) {
    for (let left = 0; left < row.length; left += 1) {
      for (let right = left + 1; right < row.length; right += 1) yield [row[left], row[right]]
    }
  }
}

/** Build one stored layout over the dictionary's edges. Every stored representation starts here. */
function storedWordGraph(kind: GraphKind, dictionary: WordDictionary, operation: string): WordGraph {
  assertDictionary(dictionary, operation)

  const adjacency = GRAPH_LAYOUTS[kind]({
    vertexCount: dictionary.size,
    directed: false,
    weighted: false,
    edges: wordEdges(dictionary),
  })

  return Object.freeze({ kind, dictionary, adjacency })
}

/**
 * The word graph as `@knotkit/graph`'s compressed sparse row layout, built from
 * the dictionary's edges.
 *
 * `O(n · wordLength + m)` time for the index and the edges, and one
 * `Int32Array` pair for the stored rows.
 *
 * @throws {WordLadderInvalidInputError} With code `INVALID_DICTIONARY` when
 * `dictionary` breaks a `WordDictionary` invariant.
 * @throws {GraphInvalidInputError} With code `MAX_CAPACITY_EXCEEDED`, raised by
 * the layout, when the runtime cannot allocate its storage.
 */
export const compressedSparseRowWordGraph: WordGraphFactory = (dictionary: WordDictionary): WordGraph =>
  storedWordGraph('compressed-sparse-row', dictionary, 'compressedSparseRowWordGraph')

/**
 * The word graph as `@knotkit/graph`'s adjacency list layout, built from the
 * dictionary's edges.
 *
 * The only mutable layout of the three. Nothing here mutates it, so it is a
 * plain storage comparison against the other two.
 *
 * @throws {WordLadderInvalidInputError} With code `INVALID_DICTIONARY` when
 * `dictionary` breaks a `WordDictionary` invariant.
 * @throws {GraphInvalidInputError} With code `MAX_CAPACITY_EXCEEDED`, raised by
 * the layout, when the runtime cannot allocate its storage.
 */
export const adjacencyListWordGraph: WordGraphFactory = (dictionary: WordDictionary): WordGraph =>
  storedWordGraph('adjacency-list', dictionary, 'adjacencyListWordGraph')

/**
 * The word graph as `@knotkit/graph`'s adjacency matrix layout, built from the
 * dictionary's edges.
 *
 * One bit per vertex pair, so 5,757 words fit in 4.1 MB. The layout refuses a
 * graph whose matrix would pass `GRAPH_MAX_MATRIX_BYTES` (256 MiB), about
 * 46,000 words, and it does so from the vertex count, before the wildcard index
 * is built or one edge is read.
 *
 * @throws {WordLadderInvalidInputError} With code `INVALID_DICTIONARY` when
 * `dictionary` breaks a `WordDictionary` invariant.
 * @throws {GraphInvalidInputError} With code `MAX_CAPACITY_EXCEEDED`, raised by
 * the layout, when the matrix would pass `GRAPH_MAX_MATRIX_BYTES` or the runtime
 * cannot allocate it.
 */
export const adjacencyMatrixWordGraph: WordGraphFactory = (dictionary: WordDictionary): WordGraph =>
  storedWordGraph('adjacency-matrix', dictionary, 'adjacencyMatrixWordGraph')

import type { Adjacency } from '@knotkit/graph'
import type { WordDictionary } from './dictionary'

/**
 * The representations of one word graph, in the order the README and the
 * benchmark table present them.
 *
 * `implicit` is first because it needs no stored edge: it answers a row by
 * generating the words one letter away. The three stored kinds are the storage
 * layouts `@knotkit/graph` builds, named exactly as that package names them, so
 * a row label here and the `kind` a stored graph reports read the same.
 */
export const WORD_GRAPH_KINDS: readonly ['implicit', 'compressed-sparse-row', 'adjacency-list', 'adjacency-matrix'] =
  Object.freeze(['implicit', 'compressed-sparse-row', 'adjacency-list', 'adjacency-matrix'])

/** The representation a {@link WordGraph} reports. */
export type WordGraphKind = (typeof WORD_GRAPH_KINDS)[number]

/**
 * A word graph: the dictionary it was built over, the adjacency that answers
 * its rows, and the representation doing the answering.
 *
 * The dictionary travels with the graph because vertex `i` of `adjacency` is
 * `dictionary.words[i]` only for the dictionary the factory read. A workload
 * names words through `dictionary` and walks rows through `adjacency`, so it
 * cannot pair a graph with a second dictionary that numbers other words.
 *
 * `adjacency` is `@knotkit/graph`'s `Adjacency`, the smallest record the graph
 * algorithms read. A stored layout puts its own `Graph` there unwrapped, so the
 * algorithms keep reading its storage directly; the implicit representation
 * puts a record that generates each row. Every representation answers every
 * row in ascending vertex id, so a search makes the same choices on all four
 * and the answers are byte-equal.
 *
 * A vertex outside `0 … vertexCount - 1` raises `INVALID_VERTEX` from every
 * representation, but from two classes: the implicit one throws this package's
 * `WordLadderInvalidInputError`, and the stored layouts throw
 * `@knotkit/graph`'s `GraphInvalidInputError`, because each package reports its
 * own failure. Match on the `code`, not on the class, when sweeping the table.
 */
export interface WordGraph {
  /** The representation answering this graph. */
  readonly kind: WordGraphKind
  /** The words the graph was built over: vertex `i` is `dictionary.words[i]`. */
  readonly dictionary: WordDictionary
  /** The rows of the graph, one vertex per word. */
  readonly adjacency: Adjacency
}

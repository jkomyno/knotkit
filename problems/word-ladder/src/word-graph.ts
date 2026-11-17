import type { Adjacency } from '@knotkit/graph'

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
 * A word graph, and the representation that answers it.
 *
 * This is the smallest record the graph algorithms read
 * (`@knotkit/graph`'s `Adjacency`) plus the `kind` discriminant, and it is
 * deliberately not that package's `Graph`: the three workloads here need a row
 * walk and nothing else, and the implicit representation has no edges to report
 * a count for. A stored layout returns a `Graph`, which satisfies this
 * interface as it stands.
 *
 * Every representation answers every row in ascending vertex id, so a search
 * makes the same choices on all four and the answers are byte-equal.
 *
 * A vertex outside `0 … vertexCount - 1` raises `INVALID_VERTEX` from every
 * representation, but from two classes: the implicit one throws this package's
 * `WordLadderInvalidInputError`, and the stored layouts throw
 * `@knotkit/graph`'s `GraphInvalidInputError`, because each package reports its
 * own failure. Match on the `code`, not on the class, when sweeping the table.
 */
export interface WordGraph extends Adjacency {
  /** The representation answering this graph. */
  readonly kind: WordGraphKind
}

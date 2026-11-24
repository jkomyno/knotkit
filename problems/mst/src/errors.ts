import { InvalidInputError, ParseError } from 'knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/problem-mst`.
 *
 * The list spans both throwing classes: {@link MstParseError} for malformed
 * graph text (`PARSE_ERROR`) and {@link MstInvalidInputError} for graphs no
 * spanning tree exists over (`EMPTY_GRAPH`, `DISCONNECTED_GRAPH`) or a
 * `randomGraph` size no connected graph has (`INVALID_GRAPH_SIZE`). A
 * disconnected graph is a caller-input failure rather than a parse failure:
 * the text decoded fine, the graph it describes simply has no spanning tree.
 */
export const MST_ERROR_CODES = ['PARSE_ERROR', 'EMPTY_GRAPH', 'DISCONNECTED_GRAPH', 'INVALID_GRAPH_SIZE'] as const

/** A machine-readable error code emitted by `@knotkit/problem-mst`, derived from {@link MST_ERROR_CODES}. */
export type MstErrorCode = (typeof MST_ERROR_CODES)[number]

/** Thrown when graph text is malformed: a bad header, a truncated edge list, or a non-integer token. */
export class MstParseError extends ParseError<MstErrorCode> {
  readonly moduleName = '@knotkit/problem-mst' as const
}

/** Thrown when a solver is handed a graph that has no spanning tree, or a generator a size no connected graph has. */
export class MstInvalidInputError extends InvalidInputError<MstErrorCode> {
  readonly moduleName = '@knotkit/problem-mst' as const
}

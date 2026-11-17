import { InvalidInputError, ParseError } from '@knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `@knotkit/graph`. */
export const GRAPH_INVALID_INPUT_ERROR_CODES = [
  'INVALID_VERTEX_COUNT',
  'INVALID_VERTEX',
  'INVALID_EDGE',
  'INVALID_WEIGHT',
  'MISSING_WEIGHT',
  'UNEXPECTED_WEIGHT',
  'INVALID_FLAG',
  'SELF_LOOP',
  'PARALLEL_EDGE',
  'PARALLEL_EDGES_UNSUPPORTED',
  'NEGATIVE_WEIGHT',
  'DIRECTED_GRAPH_REQUIRED',
  'UNDIRECTED_GRAPH_REQUIRED',
  'INVALID_GRID',
  'MAX_CAPACITY_EXCEEDED',
  'MODIFIED_DURING_ITERATION',
  'FOREIGN_GRAPH',
  'SERIALIZATION_LIMIT_EXCEEDED',
] as const

/** Codes carried specifically by {@link GraphParseError}. */
export const GRAPH_PARSE_ERROR_CODES = [
  'INVALID_PACKAGE_HEADER',
  'UNKNOWN_KIND',
  'INVALID_EDGE_SEQUENCE',
  'INVALID_GRAPH_FLAGS',
  'INVALID_MAGIC',
  'UNSUPPORTED_ENVELOPE_VERSION',
  'UNSUPPORTED_PAYLOAD_VERSION',
  'INVALID_SECTION_GEOMETRY',
  'NONZERO_PADDING',
  'MISALIGNED_SECTION',
  'TRUNCATED_PAYLOAD',
  'INVALID_CODEC_RESULT',
  'DECODE_BUDGET_EXCEEDED',
  'UNSTABLE_BUFFER',
  'WRONG_FORMAT',
  'INTEGRITY_MISMATCH',
] as const

/** A machine-readable invalid-input code emitted by `@knotkit/graph`. */
export type GraphInvalidInputErrorCode = (typeof GRAPH_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `@knotkit/graph`. */
export type GraphParseErrorCode = (typeof GRAPH_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/graph`. */
export type GraphErrorCode = GraphInvalidInputErrorCode | GraphParseErrorCode

/** Every code emitted by `@knotkit/graph`, in stable category order. */
export const GRAPH_ERROR_CODES: readonly GraphErrorCode[] = [
  ...new Set([...GRAPH_INVALID_INPUT_ERROR_CODES, ...GRAPH_PARSE_ERROR_CODES]),
]

/**
 * Thrown when a caller passes a vertex outside the graph, an edge or weight the
 * graph's flags forbid, an algorithm a graph of the wrong direction, a grid with
 * bad dimensions, or an object the package did not produce where only its own
 * graph will do.
 */
export class GraphInvalidInputError extends InvalidInputError<GraphInvalidInputErrorCode> {
  readonly packageName = '@knotkit/graph' as const
}

/** Thrown when decoding a `serializeGraph` artifact that is malformed or internally inconsistent. */
export class GraphParseError extends ParseError<GraphParseErrorCode> {
  readonly packageName = '@knotkit/graph' as const
}

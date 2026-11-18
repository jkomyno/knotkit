import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/problem-metric-tsp` while decoding TSPLIB text.
 *
 * One code covers every decode failure, as in `@knotkit/problem-min-cut`: the
 * message names the violated rule, and a caller either has usable text or
 * does not.
 */
export const METRIC_TSP_PARSE_ERROR_CODES = ['PARSE_ERROR'] as const

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/problem-metric-tsp` for caller-contract violations.
 *
 * `INVALID_VERTEX_COUNT` covers an instance without vertices,
 * `INVALID_COORDINATE` a missing point, a point that is not finite, or a point
 * pair that produces no finite distance or one past
 * `floor(Number.MAX_SAFE_INTEGER / vertexCount)`, `INVALID_DISTANCE_KIND` an
 * edge-weight rule that is not in `DISTANCE_KINDS`, `MAX_CAPACITY_EXCEEDED` an
 * instance whose dense distance table would pass
 * `METRIC_TSP_MAX_DISTANCE_BYTES`, `INVALID_TOUR` a tour that is not a
 * permutation of the instance's vertices, `TOO_MANY_CITIES` an exact solve
 * past `HELD_KARP_MAX_VERTEX_COUNT`, and `INVALID_VERTEX` a distance read for
 * a value that is not one of the instance's vertices.
 */
export const METRIC_TSP_INVALID_INPUT_ERROR_CODES = [
  'INVALID_VERTEX_COUNT',
  'INVALID_COORDINATE',
  'INVALID_DISTANCE_KIND',
  'MAX_CAPACITY_EXCEEDED',
  'INVALID_TOUR',
  'TOO_MANY_CITIES',
  'INVALID_VERTEX',
] as const

/** A machine-readable error code emitted by `@knotkit/problem-metric-tsp` while decoding text. */
export type MetricTspParseErrorCode = (typeof METRIC_TSP_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/problem-metric-tsp` for a caller-contract violation. */
export type MetricTspInvalidInputErrorCode = (typeof METRIC_TSP_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/problem-metric-tsp`, derived from the two categories. */
export type MetricTspErrorCode = MetricTspParseErrorCode | MetricTspInvalidInputErrorCode

/** Every machine-readable error code emitted by `@knotkit/problem-metric-tsp`, derived from the two categories. */
export const METRIC_TSP_ERROR_CODES: readonly MetricTspErrorCode[] = Object.freeze([
  ...METRIC_TSP_PARSE_ERROR_CODES,
  ...METRIC_TSP_INVALID_INPUT_ERROR_CODES,
])

/** Thrown when TSPLIB text is malformed: a missing header, an unsupported edge-weight type, or a bad coordinate row. */
export class MetricTspParseError extends ParseError<MetricTspParseErrorCode> {
  readonly packageName = '@knotkit/problem-metric-tsp' as const
}

/** Thrown when an instance, a tour, or a solver budget violates this package's contract. */
export class MetricTspInvalidInputError extends InvalidInputError<MetricTspInvalidInputErrorCode> {
  readonly packageName = '@knotkit/problem-metric-tsp' as const
}

import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/problem-min-cut`.
 *
 * The list spans both throwing classes: {@link MinCutParseError} for
 * malformed adjacency-list text (`PARSE_ERROR`) and
 * {@link MinCutInvalidInputError} for everything a caller hands a solver or
 * estimator directly. `INVALID_GRAPH` covers structural failures such as an
 * out-of-range endpoint or a self-loop, `TOO_FEW_VERTICES` and
 * `DISCONNECTED_GRAPH` cover graphs no global cut exists over, and
 * `INVALID_TRIAL_COUNT` and `INVALID_FAILURE_PROBABILITY` cover the budget
 * arguments. A disconnected graph is a caller-input failure rather than a
 * parse failure: the text decoded fine, the graph it describes simply has a
 * trivial cut of size zero that the contraction never terminates on.
 */
export const MIN_CUT_ERROR_CODES = [
  'PARSE_ERROR',
  'INVALID_GRAPH',
  'TOO_FEW_VERTICES',
  'DISCONNECTED_GRAPH',
  'INVALID_TRIAL_COUNT',
  'INVALID_FAILURE_PROBABILITY',
] as const

/** A machine-readable error code emitted by `@knotkit/problem-min-cut`, derived from {@link MIN_CUT_ERROR_CODES}. */
export type MinCutErrorCode = (typeof MIN_CUT_ERROR_CODES)[number]

/** Thrown when adjacency-list text is malformed: a bad token, a duplicate or missing row, a self-loop, or an asymmetric edge. */
export class MinCutParseError extends ParseError<MinCutErrorCode> {
  readonly packageName = '@knotkit/problem-min-cut' as const
}

/** Thrown when a solver or estimator is handed a graph or budget that violates the minimum-cut contract. */
export class MinCutInvalidInputError extends InvalidInputError<MinCutErrorCode> {
  readonly packageName = '@knotkit/problem-min-cut' as const
}

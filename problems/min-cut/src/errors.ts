import { InvalidInputError, ParseError } from '@knotkit/errors'

/** Machine-readable error codes emitted by `@knotkit/problem-min-cut`. */
export const MIN_CUT_ERROR_CODES = [
  'PARSE_ERROR',
  'INVALID_GRAPH',
  'TOO_FEW_VERTICES',
  'DISCONNECTED_GRAPH',
  'INVALID_TRIAL_COUNT',
  'INVALID_FAILURE_PROBABILITY',
] as const

/** A machine-readable error code emitted by this package. */
export type MinCutErrorCode = (typeof MIN_CUT_ERROR_CODES)[number]

/** Thrown when adjacency-list text cannot be decoded as a symmetric graph. */
export class MinCutParseError extends ParseError<MinCutErrorCode> {}

/** Thrown when a graph or solver option violates the minimum-cut contract. */
export class MinCutInvalidInputError extends InvalidInputError<MinCutErrorCode> {}

import { InvalidInputError } from 'knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `knotkit/interval-index`. */
export const INTERVAL_INDEX_INVALID_INPUT_ERROR_CODES = ['INVALID_INTERVAL', 'MODIFIED_DURING_ITERATION'] as const

/** A machine-readable invalid-input code emitted by `knotkit/interval-index`. */
export type IntervalIndexInvalidInputErrorCode = (typeof INTERVAL_INDEX_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `knotkit/interval-index`. */
export type IntervalIndexErrorCode = IntervalIndexInvalidInputErrorCode

/** Every code emitted by `knotkit/interval-index`, derived from the invalid-input list. */
export const INTERVAL_INDEX_ERROR_CODES: readonly IntervalIndexErrorCode[] = [
  ...INTERVAL_INDEX_INVALID_INPUT_ERROR_CODES,
] as const

/**
 * Thrown when an interval or a query range has a start that sorts after its end, or when an iterator advances after
 * the index it walks changed.
 */
export class IntervalIndexInvalidInputError extends InvalidInputError<IntervalIndexInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/interval-index' as const
}

import { InvalidInputError } from 'knotkit/errors'

/** The canonical list of invalid-input codes emitted by the solver. */
export const FIXPOINT_INVALID_INPUT_ERROR_CODES = [
  'INVALID_EVALUATION_BUDGET',
  'DUPLICATE_EQUATION',
  'UNKNOWN_ROOT',
  'UNKNOWN_DEPENDENCY',
  'UNDECLARED_DEPENDENCY',
  'NON_ASCENDING_FACT',
] as const

/** An invalid-input code emitted by `knotkit/fixpoint`. */
export type FixpointInvalidInputErrorCode = (typeof FIXPOINT_INVALID_INPUT_ERROR_CODES)[number]

/** An error code emitted by `knotkit/fixpoint`. */
export type FixpointErrorCode = FixpointInvalidInputErrorCode

/** All error codes emitted by `knotkit/fixpoint`. */
export const FIXPOINT_ERROR_CODES: readonly FixpointErrorCode[] = [...FIXPOINT_INVALID_INPUT_ERROR_CODES] as const

/** A malformed equation system or an observed violation of the fact order. */
export class FixpointInvalidInputError extends InvalidInputError<FixpointInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/fixpoint' as const
}

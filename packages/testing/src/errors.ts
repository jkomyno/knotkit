import { InvalidInputError } from 'knotkit/errors'

/**
 * The canonical list of codes this package's own error carries.
 *
 * `NOT_THROWN` covers a probe that was expected to throw and returned instead;
 * `NOT_JSON` covers a value the JSON round trip cannot carry, such as one with
 * a circular reference; `INVALID_ARTIFACT` covers a conformance sample that is
 * not a valid envelope to begin with; `NON_CONFIGURABLE_GLOBAL` covers a global
 * `replaceGlobal` cannot redefine. All are harness mistakes, which is why
 * they are invalid input rather than a parse failure: the sample is the
 * suite's own fixture, not untrusted bytes.
 */
export const TESTING_INVALID_INPUT_ERROR_CODES = [
  'NOT_THROWN',
  'NOT_JSON',
  'INVALID_ARTIFACT',
  'NON_CONFIGURABLE_GLOBAL',
] as const

/** A machine-readable code emitted by `knotkit/testing`. */
export type TestingInvalidInputErrorCode = (typeof TESTING_INVALID_INPUT_ERROR_CODES)[number]

/** Every code emitted by `knotkit/testing`, derived from the category list. */
export const TESTING_ERROR_CODES: readonly TestingInvalidInputErrorCode[] = [...TESTING_INVALID_INPUT_ERROR_CODES]

/** Every code emitted by `knotkit/testing`. */
export type TestingErrorCode = TestingInvalidInputErrorCode

/**
 * Thrown when a harness helper is given something it cannot measure: a probe
 * that returns instead of throwing, a value the JSON round trip cannot carry,
 * or a conformance sample that is not a valid artifact.
 *
 * A helper that let a platform `TypeError` escape would make the failure look
 * like a defect in the code under test rather than in the harness call, so every
 * case carries a code the caller can branch on.
 */
export class TestingInvalidInputError extends InvalidInputError<TestingInvalidInputErrorCode> {
  readonly moduleName = 'knotkit/testing' as const
}

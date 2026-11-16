import { InvalidInputError, ParseError } from '@knotkit/errors'
import { WIRE_FAILURE_CODES, type WireFailureCode } from '@knotkit/wire'

const invalidInputCodes = [
  'INVALID_ADDRESS',
  'INVALID_HASH',
  'INVALID_ARTIFACT',
  'HASH_FAILURE',
  'BACKEND_FAILURE',
] as const

/** A machine-readable caller-contract code emitted by `@knotkit/cas`. */
export type CasInvalidInputErrorCode = (typeof invalidInputCodes)[number]

/**
 * Every caller-contract code this package throws.
 *
 * `INVALID_ADDRESS` rejects an address that is not a safe storage key before a
 * backend sees it. `INVALID_HASH` rejects a hash output that would not be one,
 * which turns a misconfigured hash into a named failure instead of a store full
 * of keys no other process can reproduce. `INVALID_ARTIFACT` covers an artifact
 * `@knotkit/wire` cannot frame. `HASH_FAILURE` and `BACKEND_FAILURE` cover an
 * injected dependency that threw: the injection is part of the caller's
 * contract, so its failure is the caller's to fix, and it must not escape as an
 * anonymous exception from inside a library call.
 */
export const CAS_INVALID_INPUT_ERROR_CODES: Readonly<typeof invalidInputCodes> = Object.freeze(invalidInputCodes)

/**
 * The parse codes this package adds to the shared wire failures. They are the
 * canonical spelling; the union below combines them with wire's, so neither
 * side restates the other.
 */
const casParseCodes = ['ADDRESS_MISMATCH', 'ADDRESS_COLLISION'] as const

/** A machine-readable parse code emitted by `@knotkit/cas`. */
export type CasParseErrorCode = WireFailureCode | (typeof casParseCodes)[number]

/**
 * Every parse code this package throws.
 *
 * The twelve shared wire-validation failures, plus the two failures only a
 * content-addressed store can report: `ADDRESS_MISMATCH`, when the bytes read
 * back do not hash to the address they were stored under, and
 * `ADDRESS_COLLISION`, when they hash to it but are not the artifact that was
 * asked to be stored. Both mean the store cannot vouch for the content, which
 * is the one promise this package makes.
 */
export const CAS_PARSE_ERROR_CODES: readonly CasParseErrorCode[] = Object.freeze([
  ...Object.values(WIRE_FAILURE_CODES),
  ...casParseCodes,
])

/** A machine-readable code emitted by `@knotkit/cas`. */
export type CasErrorCode = CasInvalidInputErrorCode | CasParseErrorCode

/** Every code emitted by `@knotkit/cas`, in stable category order. */
export const CAS_ERROR_CODES: readonly CasErrorCode[] = Object.freeze([
  ...CAS_INVALID_INPUT_ERROR_CODES,
  ...CAS_PARSE_ERROR_CODES,
])

/** Thrown when a caller passes an address, hash output, or artifact the store cannot accept. */
export class CasInvalidInputError extends InvalidInputError<CasInvalidInputErrorCode> {
  readonly packageName = '@knotkit/cas' as const
}

/** Thrown when stored bytes are not the artifact the address names, or fail wire validation. */
export class CasParseError extends ParseError<CasParseErrorCode> {
  readonly packageName = '@knotkit/cas' as const
}

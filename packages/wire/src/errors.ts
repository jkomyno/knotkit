import { InvalidInputError } from '@knotkit/errors'

const invalidInputErrorCodes = [
  'INVALID_ARGUMENT',
  'INVALID_STRING',
  'INVALID_CODEC_RESULT',
  'NON_INJECTIVE_CODEC',
] as const

/** Every caller-state error code emitted by {@link WireInvalidInputError}. */
export const WIRE_INVALID_INPUT_ERROR_CODES: Readonly<typeof invalidInputErrorCodes> =
  Object.freeze(invalidInputErrorCodes)

export type WireInvalidInputErrorCode = (typeof WIRE_INVALID_INPUT_ERROR_CODES)[number]
export type WireErrorCode = WireInvalidInputErrorCode

/** Every error code emitted by `@knotkit/wire`, in stable category order. */
export const WIRE_ERROR_CODES: readonly WireErrorCode[] = Object.freeze([...WIRE_INVALID_INPUT_ERROR_CODES])

/** Thrown when a caller passes an invalid `@knotkit/wire` argument. */
export class WireInvalidInputError extends InvalidInputError<WireInvalidInputErrorCode> {
  readonly packageName = '@knotkit/wire' as const
}

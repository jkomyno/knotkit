import { InvalidInputError } from 'knotkit/errors'

export const BIT_WIDTH_ALLOCATION_INVALID_INPUT_ERROR_CODES = ['INVALID_BIT_COUNT', 'INVALID_LAYER'] as const

export type BitWidthAllocationInvalidInputErrorCode = (typeof BIT_WIDTH_ALLOCATION_INVALID_INPUT_ERROR_CODES)[number]

export type BitWidthAllocationErrorCode = BitWidthAllocationInvalidInputErrorCode

export const BIT_WIDTH_ALLOCATION_ERROR_CODES: readonly BitWidthAllocationErrorCode[] = [
  ...BIT_WIDTH_ALLOCATION_INVALID_INPUT_ERROR_CODES,
]

export class BitWidthAllocationInvalidInputError extends InvalidInputError<BitWidthAllocationInvalidInputErrorCode> {
  readonly moduleName = '@knotkit/problem-bit-width-allocation' as const
}

import { InvalidInputError } from 'knotkit/errors'

export const QUANTIZED_DOT_PRODUCT_INVALID_INPUT_ERROR_CODES = ['NON_FINITE_WEIGHT', 'INVALID_DIMENSIONS'] as const

export type QuantizedDotProductInvalidInputErrorCode = (typeof QUANTIZED_DOT_PRODUCT_INVALID_INPUT_ERROR_CODES)[number]

export type QuantizedDotProductErrorCode = QuantizedDotProductInvalidInputErrorCode

export const QUANTIZED_DOT_PRODUCT_ERROR_CODES: readonly QuantizedDotProductErrorCode[] = [
  ...QUANTIZED_DOT_PRODUCT_INVALID_INPUT_ERROR_CODES,
]

export class QuantizedDotProductInvalidInputError extends InvalidInputError<QuantizedDotProductInvalidInputErrorCode> {
  readonly moduleName = '@knotkit/problem-quantized-dot-product' as const
}

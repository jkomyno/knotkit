import { InvalidInputError } from '@knotkit/errors'

export const SLIDING_WINDOW_MEDIAN_INVALID_INPUT_ERROR_CODES = ['INVALID_WIDTH', 'NAN_VALUE'] as const
export type SlidingWindowMedianErrorCode = (typeof SLIDING_WINDOW_MEDIAN_INVALID_INPUT_ERROR_CODES)[number]
export const SLIDING_WINDOW_MEDIAN_ERROR_CODES: readonly SlidingWindowMedianErrorCode[] = [
  ...SLIDING_WINDOW_MEDIAN_INVALID_INPUT_ERROR_CODES,
]

export class SlidingWindowMedianInvalidInputError extends InvalidInputError<SlidingWindowMedianErrorCode> {
  readonly packageName = '@knotkit/problem-sliding-window-median' as const
}

export function assertOrderedValues(values: readonly number[]): void {
  if (values.includes(NaN)) {
    throw new SlidingWindowMedianInvalidInputError('NAN_VALUE', 'values must be ordered numbers')
  }
}

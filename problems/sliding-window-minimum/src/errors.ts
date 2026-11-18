import { InvalidInputError } from '@knotkit/errors'

export const SLIDING_WINDOW_MINIMUM_INVALID_INPUT_ERROR_CODES = ['INVALID_WIDTH'] as const
export type SlidingWindowMinimumErrorCode = (typeof SLIDING_WINDOW_MINIMUM_INVALID_INPUT_ERROR_CODES)[number]
export const SLIDING_WINDOW_MINIMUM_ERROR_CODES: readonly SlidingWindowMinimumErrorCode[] = [
  ...SLIDING_WINDOW_MINIMUM_INVALID_INPUT_ERROR_CODES,
]

export class SlidingWindowMinimumInvalidInputError extends InvalidInputError<SlidingWindowMinimumErrorCode> {
  readonly packageName = '@knotkit/problem-sliding-window-minimum' as const
}

export function assertWidth(width: number): void {
  if (!Number.isSafeInteger(width) || width < 1) {
    throw new SlidingWindowMinimumInvalidInputError('INVALID_WIDTH', 'width must be a positive safe integer')
  }
}

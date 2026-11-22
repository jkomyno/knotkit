import { InvalidInputError } from 'knotkit/errors'

export const CONTEXT_SELECTION_INVALID_INPUT_ERROR_CODES = [
  'INVALID_BUDGET',
  'INVALID_OPTIONS',
  'INVALID_TOKENS',
  'DUPLICATE_ID',
  'INVALID_GAIN',
  'INVALID_CACHE_PROBABILITY',
] as const

export type ContextSelectionInvalidInputErrorCode = (typeof CONTEXT_SELECTION_INVALID_INPUT_ERROR_CODES)[number]
export type ContextSelectionErrorCode = ContextSelectionInvalidInputErrorCode

export const CONTEXT_SELECTION_ERROR_CODES: readonly ContextSelectionErrorCode[] = [
  ...CONTEXT_SELECTION_INVALID_INPUT_ERROR_CODES,
]

export class ContextSelectionInvalidInputError extends InvalidInputError<ContextSelectionInvalidInputErrorCode> {
  readonly moduleName = '@knotkit/problem-context-selection' as const
}

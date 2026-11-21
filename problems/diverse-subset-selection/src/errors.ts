import { InvalidInputError } from 'knotkit/errors'

export const DIVERSE_SUBSET_SELECTION_INVALID_INPUT_ERROR_CODES = [
  'INVALID_SUBSET_SIZE',
  'INVALID_CANDIDATE',
  'INSUFFICIENT_RANK',
] as const

export type DiverseSubsetSelectionInvalidInputErrorCode =
  (typeof DIVERSE_SUBSET_SELECTION_INVALID_INPUT_ERROR_CODES)[number]

export type DiverseSubsetSelectionErrorCode = DiverseSubsetSelectionInvalidInputErrorCode

export const DIVERSE_SUBSET_SELECTION_ERROR_CODES: readonly DiverseSubsetSelectionErrorCode[] = [
  ...DIVERSE_SUBSET_SELECTION_INVALID_INPUT_ERROR_CODES,
]

export class DiverseSubsetSelectionInvalidInputError extends InvalidInputError<DiverseSubsetSelectionInvalidInputErrorCode> {
  readonly moduleName = '@knotkit/problem-diverse-subset-selection' as const
}

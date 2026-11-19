import { InvalidInputError } from '@knotkit/errors'

export const FREQUENCY_TABLE_INVALID_INPUT_ERROR_CODES = [
  'INVALID_CAPACITY',
  'INVALID_INDEX',
  'INVALID_RANGE',
  'INVALID_DELTA',
  'COUNT_UNDERFLOW',
  'COUNT_OVERFLOW',
] as const
export const FREQUENCY_TABLE_ERROR_CODES: typeof FREQUENCY_TABLE_INVALID_INPUT_ERROR_CODES =
  FREQUENCY_TABLE_INVALID_INPUT_ERROR_CODES
export type FrequencyTableInvalidInputErrorCode = (typeof FREQUENCY_TABLE_INVALID_INPUT_ERROR_CODES)[number]
export type FrequencyTableErrorCode = FrequencyTableInvalidInputErrorCode

/** A key, rank, range, or count update falls outside the frequency table's domain. */
export class FrequencyTableInvalidInputError extends InvalidInputError<FrequencyTableInvalidInputErrorCode> {
  readonly packageName = '@knotkit/frequency-table' as const
}

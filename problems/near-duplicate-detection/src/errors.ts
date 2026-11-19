import { InvalidInputError } from '@knotkit/errors'

/** Invalid detection options, a short document, or banding that needs more coordinates than the signature contains. */
export const NEAR_DUPLICATE_DETECTION_INVALID_INPUT_ERROR_CODES = [
  'INVALID_OPTIONS',
  'DOCUMENT_TOO_SHORT',
  'BANDING_EXCEEDS_SIGNATURE',
] as const

/** A machine-readable invalid-input code emitted by the near-duplicate detection problem. */
export type NearDuplicateDetectionInvalidInputErrorCode =
  (typeof NEAR_DUPLICATE_DETECTION_INVALID_INPUT_ERROR_CODES)[number]

export type NearDuplicateDetectionErrorCode = NearDuplicateDetectionInvalidInputErrorCode

export const NEAR_DUPLICATE_DETECTION_ERROR_CODES: readonly NearDuplicateDetectionErrorCode[] = [
  ...NEAR_DUPLICATE_DETECTION_INVALID_INPUT_ERROR_CODES,
]

/** A document or option violates the detection contract. */
export class NearDuplicateDetectionInvalidInputError extends InvalidInputError<NearDuplicateDetectionInvalidInputErrorCode> {
  readonly packageName = '@knotkit/problem-near-duplicate-detection' as const
}

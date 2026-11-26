import { NearDuplicateDetectionInvalidInputError } from '../errors'
import type { BandingOptions, DetectionOptions } from '../options'

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new NearDuplicateDetectionInvalidInputError('INVALID_OPTIONS', `${name} must be a positive safe integer`)
  }
}

export function assertDetectionOptions({ wordWindowLength, similarityThreshold }: DetectionOptions): void {
  assertPositiveInteger(wordWindowLength, 'wordWindowLength')

  if (!Number.isFinite(similarityThreshold) || similarityThreshold < 0 || similarityThreshold > 1) {
    throw new NearDuplicateDetectionInvalidInputError('INVALID_OPTIONS', 'similarityThreshold must be in [0, 1]')
  }
}

export function assertDocumentLength(wordCount: number, wordWindowLength: number, document: number): void {
  if (wordCount < wordWindowLength) {
    throw new NearDuplicateDetectionInvalidInputError(
      'DOCUMENT_TOO_SHORT',
      `Document ${document} has ${wordCount} words, but needs at least ${wordWindowLength} for one word window`,
    )
  }
}

export function assertBanding({ bandCount, rowsPerBand }: BandingOptions, signatureSize: number): void {
  assertPositiveInteger(bandCount, 'bandCount')
  assertPositiveInteger(rowsPerBand, 'rowsPerBand')

  if (bandCount * rowsPerBand > signatureSize) {
    throw new NearDuplicateDetectionInvalidInputError(
      'BANDING_EXCEEDS_SIGNATURE',
      `bandCount × rowsPerBand must be at most signatureSize (${signatureSize})`,
    )
  }
}

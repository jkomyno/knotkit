import { ScalarSketchParseError } from '../../errors'
import { MINHASH_MAX_SIGNATURE_SIZE, MINHASH_MIN_SIGNATURE_SIZE } from '../../internal/validation'
import { MAX_UINT32, checkedProductStateByteLength, isPowerOfTwo, requireUnsignedInteger } from '../support'

const MINHASH_WORDS_PER_COORDINATE = 2

/** Validate a persisted signature size and derive the word count its state must carry. */
export function validateMinHashDimensions(signatureSizeValue: unknown): {
  readonly signatureSize: number
  readonly wordCount: number
} {
  const signatureSize = requireUnsignedInteger(signatureSizeValue, MAX_UINT32, 'MinHash signatureSize')
  if (
    signatureSize < MINHASH_MIN_SIGNATURE_SIZE ||
    signatureSize > MINHASH_MAX_SIGNATURE_SIZE ||
    !isPowerOfTwo(signatureSize)
  ) {
    throw new ScalarSketchParseError('INVALID_STATE', 'MinHash signatureSize is invalid')
  }
  checkedProductStateByteLength(
    signatureSize,
    MINHASH_WORDS_PER_COORDINATE,
    Uint32Array.BYTES_PER_ELEMENT,
    'MinHash state',
  )
  return { signatureSize, wordCount: signatureSize * MINHASH_WORDS_PER_COORDINATE }
}

/** An unobserved signature is the canonical all-maximum word array. */
export function validateMinHashState(signatureWords: ArrayLike<number>, observed: boolean): void {
  if (observed) {
    return
  }
  for (let index = 0; index < signatureWords.length; index += 1) {
    if (signatureWords[index] !== MAX_UINT32) {
      throw new ScalarSketchParseError(
        'INVALID_STATE',
        'Unobserved MinHash state must use the canonical all-max signature',
      )
    }
  }
}

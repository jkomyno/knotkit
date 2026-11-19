import { createSignature } from './injectables'
import type { SignatureOptions } from './options'

export interface DocumentSignatures {
  readonly documentCount: number
  readonly signatureSize: number
  /** Flat rows of paired low and high words, one row per document. */
  readonly words: Uint32Array
}

/**
 * Sign each shingle row using the same MinHash coordinates and seed. Time is O(total shingles × signatureSize).
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or `STATE_TOO_LARGE` for invalid geometry.
 * @throws {HashInvalidInputError} With `INVALID_SEED` for an invalid seed.
 */
export function signDocuments(shingles: readonly Uint32Array[], options: SignatureOptions): DocumentSignatures {
  const first = createSignature(options)
  const { signatureSize } = first
  const wordsPerDocument = 2 * signatureSize
  const words = new Uint32Array(shingles.length * wordsPerDocument)
  for (let document = 0; document < shingles.length; document += 1) {
    const signature = document === 0 ? first : createSignature(options)
    for (const shingle of shingles[document]) {
      signature.update(shingle)
    }
    words.set(signature.snapshot(), document * wordsPerDocument)
  }
  return { documentCount: shingles.length, signatureSize, words }
}

import { createSignature } from './injectables'
import type { SignatureOptions } from './options'

export interface DocumentSignatures {
  readonly documentCount: number
  readonly signatureSize: number
  /** Flat rows of paired low and high words, one row per document. */
  readonly words: Uint32Array
}

/**
 * Sign each document's word-window IDs using the same MinHash coordinates and seed.
 * Time is O(total window IDs × signatureSize).
 *
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or `STATE_TOO_LARGE` for invalid geometry.
 * @throws {HashInvalidInputError} With `INVALID_SEED` for an invalid seed.
 */
export function signDocuments(windowIds: readonly Uint32Array[], options: SignatureOptions): DocumentSignatures {
  const empty = createSignature(options)
  const { signatureSize } = empty
  const wordsPerDocument = 2 * signatureSize
  const words = new Uint32Array(windowIds.length * wordsPerDocument)
  for (let document = 0; document < windowIds.length; document += 1) {
    const signature = empty.reduce(signatureSize)
    for (const id of windowIds[document]) {
      signature.update(id)
    }
    words.set(signature.snapshot(), document * wordsPerDocument)
  }
  return { documentCount: windowIds.length, signatureSize, words }
}

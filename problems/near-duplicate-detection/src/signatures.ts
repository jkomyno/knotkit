import type { createSignature } from './injectables'

export interface DocumentSignatures {
  readonly documentCount: number
  readonly signatureSize: number
  /** Flat rows of paired low and high words, one row per document. */
  readonly words: Uint32Array
}

/**
 * Sign each document's word-window IDs using copies of the supplied empty MinHash.
 * Time is O(total window IDs × signatureSize).
 */
export function signDocuments(
  windowIds: readonly Iterable<number>[],
  emptySignature: ReturnType<typeof createSignature>,
): DocumentSignatures {
  const { signatureSize } = emptySignature
  const wordsPerDocument = 2 * signatureSize
  const words = new Uint32Array(windowIds.length * wordsPerDocument)

  for (let document = 0; document < windowIds.length; document += 1) {
    const signature = emptySignature.reduce(signatureSize)

    for (const id of windowIds[document]) {
      signature.update(id)
    }

    words.set(signature.snapshot(), document * wordsPerDocument)
  }

  return { documentCount: windowIds.length, signatureSize, words }
}

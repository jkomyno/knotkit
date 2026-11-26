import { createBandIndex } from './injectables'
import { assertBanding } from './internal/validation'
import type { BandingOptions } from './options'
import type { DocumentSignatures } from './signatures'
import type { CandidatePairs } from './verify'

/**
 * Intern exact band keys and return an ascending, duplicate-free candidate traversal. Each key includes
 * the band index so matching words at different positions cannot create a candidate.
 *
 * @throws {NearDuplicateDetectionInvalidInputError} With `INVALID_OPTIONS` or `BANDING_EXCEEDS_SIGNATURE`.
 * @throws {InvertedIndexInvalidInputError} With `MAX_CAPACITY_EXCEEDED` when the index cannot store the postings.
 */
export function bandCandidates(signatures: DocumentSignatures, options: BandingOptions): CandidatePairs {
  const { documentCount, signatureSize, words } = signatures
  const { bandCount, rowsPerBand } = options

  assertBanding(options, signatureSize)
  const bandWords = 2 * rowsPerBand
  const keys = new Map<string, number>()
  const ordinals = new Uint32Array(documentCount * bandCount)
  const documents = Array.from({ length: documentCount }, (_, document) => document)
  const rowOf = (document: number): Uint32Array => ordinals.subarray(document * bandCount, (document + 1) * bandCount)
  const index = createBandIndex(documents, (document) => {
    const row = rowOf(document)
    const start = document * 2 * signatureSize

    for (let band = 0; band < bandCount; band += 1) {
      const offset = start + band * bandWords
      const key = `${band}:${words.subarray(offset, offset + bandWords).join(',')}`

      let ordinal = keys.get(key)

      if (ordinal === undefined) {
        ordinal = keys.size
        keys.set(key, ordinal)
      }

      row[band] = ordinal
    }

    return row
  })

  return (visit): void => {
    for (const left of documents) {
      index.forEachAny(rowOf(left), (right) => {
        if (right > left) {
          visit(left, right)
        }
      })
    }
  }
}

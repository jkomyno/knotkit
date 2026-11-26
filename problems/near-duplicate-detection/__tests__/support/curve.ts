import { jaccardSimilarity } from 'knotkit/distance'
import { bandCandidates } from '../../src/bands'
import { exhaustiveCandidates, groupPairs } from '../../src/detect'
import { createSignature, DISJOINT_SET_PRESETS } from '../../src/injectables'
import type { BandingOptions, DetectionOptions, SignatureOptions } from '../../src/options'
import { wordWindowIds } from '../../src/word-windows'
import { type DocumentSignatures, signDocuments } from '../../src/signatures'
import { type VerifiedCandidates, verifyCandidates } from '../../src/verify'

export const PINNED_OPTIONS: DetectionOptions & SignatureOptions & BandingOptions = {
  bandCount: 16,
  rowsPerBand: 4,
  wordWindowLength: 3,
  similarityThreshold: 0.6,
  signatureSize: 128,
  seed: 42n,
}

export const BAND_SETTINGS: readonly BandingOptions[] = [
  PINNED_OPTIONS,
  { bandCount: 24, rowsPerBand: 3 },
  { bandCount: 48, rowsPerBand: 2 },
]

const BIN_COUNT = 10

export function candidateProbability(similarity: number, { bandCount, rowsPerBand }: BandingOptions): number {
  return 1 - (1 - similarity ** rowsPerBand) ** bandCount
}

interface Evaluation {
  readonly windowIds: readonly ReadonlySet<number>[]
  readonly signatures: DocumentSignatures
  readonly baseline: { readonly candidateCount: number; readonly verifiedCount: number }
  readonly pairBins: Uint8Array
  readonly similarities: readonly ReadonlyMap<number, number>[]
}

interface SimilarityBin {
  readonly minimum: number
  readonly maximum: number
  readonly total: number
  readonly candidates: number
  readonly expectedRate: number
}

export interface BandMeasurement extends VerifiedCandidates {
  readonly groups: readonly (readonly number[])[]
  readonly recall: number
  readonly bins: readonly SimilarityBin[]
}

export function prepareEvaluation(documents: readonly string[]): Evaluation {
  const { wordWindowLength, similarityThreshold } = PINNED_OPTIONS
  const windowIds = wordWindowIds(documents, wordWindowLength)
  const signatures = signDocuments(windowIds, createSignature(PINNED_OPTIONS))

  let candidateCount = 0
  let verifiedCount = 0
  const similarities = Array.from({ length: BIN_COUNT }, () => new Map<number, number>())
  const pairBins = new Uint8Array(documents.length * documents.length)

  exhaustiveCandidates(documents.length)((left, right) => {
    candidateCount += 1
    const similarity = jaccardSimilarity(windowIds[left], windowIds[right])

    if (similarity >= similarityThreshold) {
      verifiedCount += 1
    }

    const bin = Math.min(BIN_COUNT - 1, Math.floor(similarity * BIN_COUNT))

    pairBins[left * documents.length + right] = bin
    const counts = similarities[bin]

    counts.set(similarity, (counts.get(similarity) ?? 0) + 1)
  })
  return { windowIds, signatures, baseline: { candidateCount, verifiedCount }, pairBins, similarities }
}

export function measureBanding(
  { windowIds, signatures, baseline, pairBins, similarities }: Evaluation,
  options: BandingOptions,
): BandMeasurement {
  const banded = bandCandidates(signatures, options)
  const totals = new Uint32Array(BIN_COUNT)
  const verified = verifyCandidates(
    windowIds,
    (visit) =>
      banded((left, right) => {
        totals[pairBins[left * windowIds.length + right]] += 1
        visit(left, right)
      }),
    PINNED_OPTIONS.similarityThreshold,
  )
  const bins = similarities.map((counts, bin) => {
    let total = 0
    let expected = 0

    for (const [similarity, count] of counts) {
      total += count
      expected += candidateProbability(similarity, options) * count
    }

    return {
      minimum: bin / BIN_COUNT,
      maximum: (bin + 1) / BIN_COUNT,
      total,
      candidates: totals[bin],
      expectedRate: total === 0 ? 0 : expected / total,
    }
  })

  return {
    ...verified,
    groups: groupPairs(windowIds.length, verified.pairs, DISJOINT_SET_PRESETS.indexed),
    recall: baseline.verifiedCount === 0 ? 1 : verified.pairs.length / baseline.verifiedCount,
    bins,
  }
}

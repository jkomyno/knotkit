import { bandCandidates } from '../../src/bands'
import { exhaustiveCandidates, groupPairs } from '../../src/detect'
import { DISJOINT_SET_PRESETS } from '../../src/injectables'
import type { BandingOptions } from '../../src/options'
import { shingleDocuments } from '../../src/shingles'
import { type DocumentSignatures, signDocuments } from '../../src/signatures'
import { type VerifiedCandidates, scorePair, verifyCandidates } from '../../src/verify'

export const PINNED_OPTIONS: {
  readonly bandCount: number
  readonly rowsPerBand: number
  readonly shingleLength: number
  readonly similarityThreshold: number
  readonly signatureSize: number
  readonly seed: bigint
} = {
  bandCount: 16,
  rowsPerBand: 4,
  shingleLength: 3,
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

/** Model probability of at least one matching band for two sets with Jaccard similarity `similarity`. */
export function candidateProbability(similarity: number, { bandCount, rowsPerBand }: BandingOptions): number {
  return 1 - (1 - similarity ** rowsPerBand) ** bandCount
}

interface Evaluation {
  readonly shingles: readonly Uint32Array[]
  readonly signatures: DocumentSignatures
  readonly baseline: VerifiedCandidates
  readonly pairBins: Uint8Array
  readonly similarities: readonly ReadonlyMap<number, number>[]
}

interface SimilarityBin {
  readonly minimum: number
  readonly maximum: number
  readonly total: number
  readonly candidates: number
  readonly meanSimilarity: number
  readonly expectedRate: number
}

export interface BandMeasurement extends VerifiedCandidates {
  readonly groups: readonly (readonly number[])[]
  readonly recall: number
  readonly bins: readonly SimilarityBin[]
}

/** Prepare the shared signatures and exhaustive reference once for a fixed corpus. */
export function prepareEvaluation(documents: readonly string[]): Evaluation {
  const { shingleLength, similarityThreshold } = PINNED_OPTIONS
  const shingles = shingleDocuments(documents, shingleLength)
  const signatures = signDocuments(shingles, PINNED_OPTIONS)
  const exhaustive = exhaustiveCandidates(documents.length)
  const baseline = verifyCandidates(shingles, exhaustive, similarityThreshold)
  const similarities = Array.from({ length: BIN_COUNT }, () => new Map<number, number>())
  const pairBins = new Uint8Array(documents.length * documents.length)
  exhaustive((left, right) => {
    const { intersection, union } = scorePair(shingles[left], shingles[right])
    const similarity = intersection / union
    const bin = Math.min(BIN_COUNT - 1, Math.floor(similarity * BIN_COUNT))
    pairBins[left * documents.length + right] = bin
    const counts = similarities[bin]
    counts.set(similarity, (counts.get(similarity) ?? 0) + 1)
  })
  return { shingles, signatures, baseline, pairBins, similarities }
}

/** Re-band the stored signatures, verify candidates, and compare empirical and expected bin rates. */
export function measureBanding(
  { shingles, signatures, baseline, pairBins, similarities }: Evaluation,
  options: BandingOptions,
): BandMeasurement {
  const banded = bandCandidates(signatures, options)
  const totals = new Uint32Array(BIN_COUNT)
  const verified = verifyCandidates(
    shingles,
    (visit) =>
      banded((left, right) => {
        totals[pairBins[left * shingles.length + right]] += 1
        visit(left, right)
      }),
    PINNED_OPTIONS.similarityThreshold,
  )

  const bins = similarities.map((counts, bin) => {
    let total = 0
    let sum = 0
    let expected = 0
    for (const [similarity, count] of counts) {
      total += count
      sum += similarity * count
      expected += candidateProbability(similarity, options) * count
    }
    return {
      minimum: bin / BIN_COUNT,
      maximum: (bin + 1) / BIN_COUNT,
      total,
      candidates: totals[bin],
      meanSimilarity: total === 0 ? 0 : sum / total,
      expectedRate: total === 0 ? 0 : expected / total,
    }
  })
  return {
    ...verified,
    groups: groupPairs(shingles.length, verified.pairs, DISJOINT_SET_PRESETS.indexed),
    recall: baseline.pairs.length === 0 ? 1 : verified.pairs.length / baseline.pairs.length,
    bins,
  }
}

import { bandCandidates } from './bands'
import { createSignature, DISJOINT_SET_PRESETS } from './injectables'
import type { DisjointSetFactory } from './injection'
import { assertBanding, assertDetectionOptions } from './internal/validation'
import type { BandingOptions, DetectionOptions, NearDuplicateDetectionOptions, SignatureOptions } from './options'
import { wordWindowIds } from './word-windows'
import { signDocuments } from './signatures'
import { type CandidatePairs, type VerifiedCandidates, type VerifiedPair, verifyCandidates } from './verify'

export type CandidateGenerationKind = NearDuplicateDetectionOptions['kind']

export interface NearDuplicateDetectionResult extends VerifiedCandidates {
  /** Connected components with at least two members, ordered by smallest document index. */
  readonly groups: readonly (readonly number[])[]
  /** Number of unordered pairs in the corpus, including any skipped by candidate generation. */
  readonly possiblePairCount: number
}

/** A reusable detector configured for one candidate-generation kind. */
export interface CandidateGeneration<Kind extends CandidateGenerationKind = CandidateGenerationKind> {
  readonly kind: Kind
  /**
   * Find verified pairs and their connected groups. Does not mutate the documents.
   *
   * @throws {NearDuplicateDetectionInvalidInputError} With `DOCUMENT_TOO_SHORT` for a document with too few words.
   * @throws {InvertedIndexInvalidInputError} With `MAX_CAPACITY_EXCEEDED` when band postings exceed index capacity.
   * @throws {DisjointSetInvalidInputError} With `SIZE_OUT_OF_RANGE` or `MAX_SIZE_EXCEEDED` for an unsupported document count.
   */
  readonly detect: (documents: readonly string[]) => NearDuplicateDetectionResult
}

/** Enumerate every unordered pair in lexicographic index order. */
export function exhaustiveCandidates(documentCount: number): CandidatePairs {
  return (visit): void => {
    for (let left = 0; left < documentCount; left += 1) {
      for (let right = left + 1; right < documentCount; right += 1) {
        visit(left, right)
      }
    }
  }
}

/** Group verified pairs by connectivity, omitting singleton groups and ordering by first member. */
export function groupPairs(
  documentCount: number,
  pairs: readonly VerifiedPair[],
  createDisjointSet: DisjointSetFactory,
): readonly (readonly number[])[] {
  const sets = createDisjointSet(documentCount)
  for (const { left, right } of pairs) {
    sets.unite(left, right)
  }
  const groups = new Map<number, number[]>()
  for (let document = 0; document < documentCount; document += 1) {
    const representative = sets.find(document)
    const group = groups.get(representative)
    if (group === undefined) {
      groups.set(representative, [document])
    } else {
      group.push(document)
    }
  }
  return [...groups.values()].filter((group) => group.length > 1)
}

function detect(
  documents: readonly string[],
  { wordWindowLength, similarityThreshold }: DetectionOptions,
  candidatesFor: (windowIds: readonly Uint32Array[]) => CandidatePairs,
  createDisjointSet: DisjointSetFactory,
): NearDuplicateDetectionResult {
  const windowIds = wordWindowIds(documents, wordWindowLength)
  const verified = verifyCandidates(windowIds, candidatesFor(windowIds), similarityThreshold)
  return {
    ...verified,
    groups: groupPairs(documents.length, verified.pairs, createDisjointSet),
    possiblePairCount: (documents.length * Math.max(0, documents.length - 1)) / 2,
  }
}

/**
 * Build a detector that verifies every pair, quadratic in the document count.
 *
 * @throws {NearDuplicateDetectionInvalidInputError} With `INVALID_OPTIONS` for invalid detection options.
 */
export function exhaustive(
  { wordWindowLength, similarityThreshold }: DetectionOptions,
  createDisjointSet: DisjointSetFactory = DISJOINT_SET_PRESETS.indexed,
): CandidateGeneration<'exhaustive'> {
  const options = { wordWindowLength, similarityThreshold }
  assertDetectionOptions(options)
  return {
    kind: 'exhaustive',
    detect: (documents) =>
      detect(documents, options, (windowIds) => exhaustiveCandidates(windowIds.length), createDisjointSet),
  }
}

/**
 * Build a detector that verifies only pairs sharing at least one MinHash band.
 *
 * @throws {NearDuplicateDetectionInvalidInputError} With `INVALID_OPTIONS` or `BANDING_EXCEEDS_SIGNATURE`.
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or `STATE_TOO_LARGE` for invalid geometry.
 * @throws {HashInvalidInputError} With `INVALID_SEED` for an invalid seed.
 */
export function localitySensitiveHashing(
  {
    wordWindowLength,
    similarityThreshold,
    signatureSize,
    seed,
    bandCount,
    rowsPerBand,
  }: DetectionOptions & SignatureOptions & BandingOptions,
  createDisjointSet: DisjointSetFactory = DISJOINT_SET_PRESETS.indexed,
): CandidateGeneration<'locality-sensitive-hashing'> {
  const options = { wordWindowLength, similarityThreshold }
  const signatureOptions = { signatureSize, seed }
  const banding = { bandCount, rowsPerBand }
  assertDetectionOptions(options)
  const signature = createSignature(signatureOptions)
  assertBanding(banding, signature.signatureSize)
  return {
    kind: 'locality-sensitive-hashing',
    detect: (documents) =>
      detect(
        documents,
        options,
        (windowIds) => bandCandidates(signDocuments(windowIds, signatureOptions), banding),
        createDisjointSet,
      ),
  }
}

/**
 * Detect near-duplicates using the candidate-generation kind selected by `options`.
 *
 * @throws {NearDuplicateDetectionInvalidInputError} With `INVALID_OPTIONS`, `DOCUMENT_TOO_SHORT`, or
 * `BANDING_EXCEEDS_SIGNATURE`.
 * @throws {ScalarSketchInvalidInputError} With `INVALID_SIGNATURE_SIZE` or `STATE_TOO_LARGE` for invalid signature geometry.
 * @throws {HashInvalidInputError} With `INVALID_SEED` for an invalid MinHash seed.
 * @throws {InvertedIndexInvalidInputError} With `MAX_CAPACITY_EXCEEDED` when band postings exceed index capacity.
 * @throws {DisjointSetInvalidInputError} With `SIZE_OUT_OF_RANGE` or `MAX_SIZE_EXCEEDED` for an unsupported document count.
 */
export function detectNearDuplicates(
  documents: readonly string[],
  options: NearDuplicateDetectionOptions,
  createDisjointSet?: DisjointSetFactory,
): NearDuplicateDetectionResult {
  const detector =
    options.kind === 'exhaustive'
      ? exhaustive(options, createDisjointSet)
      : localitySensitiveHashing(options, createDisjointSet)
  return detector.detect(documents)
}

import { jaccardOverlap } from 'knotkit/distance'

/** Visit candidate document pairs exactly once in lexicographic index order, with left < right. */
export type CandidatePairs = (visit: (left: number, right: number) => void) => void

/** Exact intersection and union sizes for a verified pair of documents. */
export interface VerifiedPair {
  readonly left: number
  readonly right: number
  readonly intersection: number
  readonly union: number
}

export interface VerifiedCandidates {
  readonly candidateCount: number
  readonly pairs: readonly VerifiedPair[]
}

/** Score only the supplied candidates and retain pairs that meet the inclusive Jaccard threshold. */
export function verifyCandidates(
  windowIds: readonly ReadonlySet<number>[],
  candidates: CandidatePairs,
  similarityThreshold: number,
): VerifiedCandidates {
  let candidateCount = 0
  const pairs: VerifiedPair[] = []

  candidates((left, right) => {
    candidateCount += 1
    const { intersection, union, similarity } = jaccardOverlap(windowIds[left], windowIds[right])

    if (similarity >= similarityThreshold) {
      pairs.push({ left, right, intersection, union })
    }
  })
  return { candidateCount, pairs }
}

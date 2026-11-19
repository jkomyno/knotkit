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

/** Count the intersection and union of two sorted rows of distinct word-window IDs in linear time. */
export function scorePair(left: Uint32Array, right: Uint32Array): Pick<VerifiedPair, 'intersection' | 'union'> {
  let intersection = 0
  let i = 0
  let j = 0
  while (i < left.length && j < right.length) {
    const a = left[i]
    const b = right[j]
    if (a === b) {
      intersection += 1
      i += 1
      j += 1
    } else if (a < b) {
      i += 1
    } else {
      j += 1
    }
  }
  return { intersection, union: left.length + right.length - intersection }
}

/** Score only the supplied candidates and retain pairs that meet the inclusive Jaccard threshold. */
export function verifyCandidates(
  windowIds: readonly Uint32Array[],
  candidates: CandidatePairs,
  similarityThreshold: number,
): VerifiedCandidates {
  let candidateCount = 0
  const pairs: VerifiedPair[] = []
  candidates((left, right) => {
    candidateCount += 1
    const counts = scorePair(windowIds[left], windowIds[right])
    if (counts.intersection / counts.union >= similarityThreshold) {
      pairs.push({ left, right, ...counts })
    }
  })
  return { candidateCount, pairs }
}

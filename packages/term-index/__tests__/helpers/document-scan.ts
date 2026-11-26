import type { TermHit } from '../../src'

/** Reference query over the input documents, with no posting index. */
export function scanBm25(
  documents: readonly (readonly string[])[],
  query: readonly string[],
  limit: number,
  eligibleIds?: ReadonlySet<number>,
): readonly TermHit[] {
  const wanted = new Set(query)
  const frequencies = new Map<string, number>()

  let totalLength = 0

  for (const tokens of documents) {
    totalLength += tokens.length

    for (const token of new Set(tokens)) {
      if (wanted.has(token)) {
        frequencies.set(token, (frequencies.get(token) ?? 0) + 1)
      }
    }
  }

  const averageLength = totalLength / documents.length
  const weights = [...frequencies].map(
    ([term, containing]) => [term, Math.log1p((documents.length - containing + 0.5) / (containing + 0.5))] as const,
  )
  const hits: TermHit[] = []

  for (const [id, tokens] of documents.entries()) {
    if (eligibleIds !== undefined && !eligibleIds.has(id)) {
      continue
    }

    const lengthFactor = 1.2 * (0.25 + (0.75 * tokens.length) / averageLength)

    let score = 0

    for (const [term, weight] of weights) {
      const count = tokens.filter((token) => token === term).length

      if (count > 0) {
        score += (weight * 2.2 * count) / (count + lengthFactor)
      }
    }

    if (score > 0) {
      hits.push({ id, score })
    }
  }

  return hits.toSorted((left, right) => right.score - left.score || left.id - right.id).slice(0, limit)
}

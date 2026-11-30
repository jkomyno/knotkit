import { termIndex } from 'knotkit/term-index'
import { array, matmul } from 'numpy-ts/core'

interface SearchDocument {
  readonly text: string
  readonly embedding: ArrayLike<number>
}

const shortlistSize = 10
const rankOffset = 60
const stopWords = new Set(
  'a an and are as at be by can do each for from give how i in into is it of on or please that the to with you'.split(
    ' ',
  ),
)
const terms = (text: string): string[] =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((term) => !stopWords.has(term))

export function hybridDocSearch(documents: readonly SearchDocument[]) {
  const index = termIndex(documents, ({ text }) => terms(text))
  const matrix = array(
    documents.map(({ embedding }) => Array.from(embedding)),
    'float64',
  )

  return (query: string, embedding?: ArrayLike<number>) => {
    const keyword = index.search(terms(query), { limit: shortlistSize }).map(({ id }) => id)

    if (embedding === undefined) {
      return { keyword, semantic: [], hybrid: [] }
    }

    const queryVector = array(Float64Array.from(embedding), 'float64')
    const similarities = new Float64Array(matmul(matrix, queryVector).tobytes())
    const semantic = Array.from(similarities.keys())
      .toSorted((a, b) => similarities[b] - similarities[a] || a - b)
      .slice(0, shortlistSize)
    const scores = new Map<number, number>()

    for (const ranking of [keyword, semantic]) {
      for (const [rank, id] of ranking.entries()) {
        scores.set(id, (scores.get(id) ?? 0) + 1 / (rankOffset + rank + 1))
      }
    }

    const hybrid = Array.from(scores.entries())
      .toSorted(([a, left], [b, right]) => right - left || a - b)
      .map(([id]) => id)

    return { keyword, semantic, hybrid }
  }
}

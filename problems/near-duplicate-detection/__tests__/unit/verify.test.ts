import { expect, test } from 'bun:test'
import { exhaustive } from 'src'

test('uses inclusive Jaccard on distinct word windows', () => {
  const documents = ['a a b c d', 'a b c e f g']
  const similarityThreshold = 3 / 7

  expect(exhaustive({ wordWindowLength: 1, similarityThreshold }).detect(documents).pairs).toEqual([
    { left: 0, right: 1, intersection: 3, union: 7 },
  ])
  expect(
    exhaustive({ wordWindowLength: 1, similarityThreshold: similarityThreshold + Number.EPSILON / 4 }).detect(documents)
      .pairs,
  ).toEqual([])
})

test('accepts 7 / 25 at a threshold of 0.28', () => {
  const words = Array.from({ length: 25 }, (_, index) => String(index))
  const documents = [words.slice(0, 13).join(' '), words.slice(6).join(' ')]

  expect(exhaustive({ wordWindowLength: 1, similarityThreshold: 0.28 }).detect(documents).pairs).toEqual([
    { left: 0, right: 1, intersection: 7, union: 25 },
  ])
})

test('groups connected pairs and omits singleton documents', () => {
  const result = exhaustive({ wordWindowLength: 1, similarityThreshold: 0.5 }).detect(['a b', 'a b c d', 'c d', 'e'])

  expect(result.pairs.map(({ left, right }) => [left, right])).toEqual([
    [0, 1],
    [1, 2],
  ])
  expect(result.groups).toEqual([[0, 1, 2]])
  expect(result.candidateCount).toBe(6)
  expect(result.possiblePairCount).toBe(6)
})

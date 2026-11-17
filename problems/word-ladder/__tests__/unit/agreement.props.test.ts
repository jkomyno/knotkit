import fc from 'fast-check'
import {
  type WordDictionary,
  type WordGraph,
  WORD_GRAPH_KINDS,
  WORD_GRAPH_LAYOUTS,
  componentSizes,
  edgeCount,
  ladderDistribution,
  shortestLadder,
} from 'src'
import { oneLetterApart, smallDictionaries, wordAt } from '../support/dictionaries'
import { oracleDistance, oracleDistribution, oracleEdgeCount, oracleFacts } from '../support/oracle'

/**
 * Every representation, built once per generated dictionary and in
 * `WORD_GRAPH_KINDS` order, so a failure names the representation it came from.
 */
function answers<T>(dictionary: WordDictionary, compute: (graph: WordGraph) => T): T[] {
  return WORD_GRAPH_KINDS.map((kind) => compute(WORD_GRAPH_LAYOUTS[kind](dictionary)))
}

/** Assert that every answer equals the first one and that the first one is the expected answer. */
function expectAgreement<T>(all: T[], expected: T): void {
  expect(all[0]).toEqual(expected)

  for (const answer of all) expect(answer).toEqual(all[0])
}

describe('WORD_GRAPH_LAYOUTS', () => {
  it('counts the edges the pairwise scan counts, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, (dictionary) => {
        expectAgreement(answers(dictionary, edgeCount), oracleEdgeCount(dictionary))
      }),
    )
  })

  it('sizes the components the pairwise scan sizes, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, (dictionary) => {
        const facts = oracleFacts(dictionary)
        const everySizes = answers(dictionary, componentSizes)
        const [sizes] = everySizes

        expectAgreement(everySizes, sizes)
        expect(sizes.length).toBe(facts.componentCount)
        expect(sizes[0] ?? 0).toBe(facts.largestComponent)
        expect(sizes.filter((size) => size === 1).length).toBe(facts.isolated)
        expect([...sizes].toSorted((left, right) => right - left)).toEqual([...sizes])
      }),
    )
  })

  it('returns the ladder the pairwise scan distances, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, fc.nat(), fc.nat(), (dictionary, from, to) => {
        const source = wordAt(dictionary, from)
        const target = wordAt(dictionary, to)
        const expectedDistance = oracleDistance(dictionary, source, target)
        const everyLadder = answers(dictionary, (graph) =>
          shortestLadder(dictionary, graph, { from: source, to: target }),
        )
        const [ladder] = everyLadder

        expectAgreement(everyLadder, ladder)
        expect(ladder === undefined).toBe(expectedDistance < 0)

        if (ladder === undefined) return

        expect(ladder[0]).toBe(source)
        expect(ladder.at(-1)).toBe(target)
        expect(ladder.length - 1).toBe(expectedDistance)

        for (let index = 1; index < ladder.length; index += 1) {
          expect(oneLetterApart(ladder[index - 1], ladder[index])).toBe(true)
        }
      }),
    )
  })

  it('counts the same words at every distance from a source, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, fc.nat(), (dictionary, from) => {
        const source = wordAt(dictionary, from)
        const oracle = oracleDistribution(dictionary, source)
        const everyDistribution = answers(dictionary, (graph) => ladderDistribution(dictionary, graph, source))
        const [distribution] = everyDistribution

        expectAgreement(everyDistribution, distribution)
        expect([...distribution.counts]).toEqual([...oracle.counts])
        expect(distribution.maxDistance).toBe(oracle.maxDistance)
        expect(distribution.unreachable).toBe(oracle.unreachable)
      }),
    )
  })

  it('reaches a word from itself in one step, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, (dictionary) => {
        const source = dictionary.words[0]

        expectAgreement(
          answers(dictionary, (graph) => shortestLadder(dictionary, graph, { from: source, to: source })),
          [source],
        )
      }),
    )
  })
})

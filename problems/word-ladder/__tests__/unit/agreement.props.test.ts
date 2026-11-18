import fc from 'fast-check'
import { layoutRows } from '@knotkit/testing'
import {
  type LadderDistribution,
  type WordDictionary,
  WORD_GRAPH_KINDS,
  WORD_GRAPH_LAYOUTS,
  type WordGraph,
  type WordGraphKind,
  componentSizes,
  edgeCount,
  ladderDistribution,
  shortestLadder,
} from 'src'
import { oneLetterApart, smallDictionaries, wordAt } from '../support/dictionaries'
import { oracleDistance, oracleDistribution, oracleEdgeCount, oracleFacts, oracleLadder } from '../support/oracle'

const LAYOUTS = layoutRows(WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS)

/** Every representation's answer to one question, keyed by the representation, so a failure names it. */
function answers<T>(dictionary: WordDictionary, compute: (graph: WordGraph) => T): Record<WordGraphKind, T> {
  const byKind = {} as Record<WordGraphKind, T>

  for (const [kind, factory] of LAYOUTS) byKind[kind] = compute(factory(dictionary))

  return byKind
}

/** The answer every one of them has to give, as the same keyed record. */
function expectedForEvery<T>(expected: T): Record<WordGraphKind, T> {
  const byKind = {} as Record<WordGraphKind, T>

  for (const kind of WORD_GRAPH_KINDS) byKind[kind] = expected

  return byKind
}

describe('WORD_GRAPH_LAYOUTS', () => {
  it('counts the edges the pairwise scan counts, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, (dictionary) => {
        expect(answers(dictionary, (graph) => edgeCount(graph.adjacency))).toEqual(
          expectedForEvery(oracleEdgeCount(dictionary)),
        )
      }),
    )
  })

  it('sizes the components the pairwise scan sizes, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, (dictionary) => {
        const facts = oracleFacts(dictionary)
        const sizes = answers(dictionary, (graph) => componentSizes(graph.adjacency))

        expect(sizes).toEqual(expectedForEvery(sizes.implicit))
        expect(sizes.implicit.length).toBe(facts.componentCount)
        expect(sizes.implicit[0] ?? 0).toBe(facts.largestComponent)
        expect(sizes.implicit.filter((size) => size === 1).length).toBe(facts.isolated)
        expect([...sizes.implicit].toSorted((left, right) => right - left)).toEqual([...sizes.implicit])
      }),
    )
  })

  it('returns the ladder the pairwise scan returns, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, fc.nat(), fc.nat(), (dictionary, from, to) => {
        const source = wordAt(dictionary, from)
        const target = wordAt(dictionary, to)
        const expected = oracleLadder(dictionary, source, target)
        const everyLadder = answers(dictionary, (graph) => shortestLadder(graph, { from: source, to: target }))
        const ladder = everyLadder.implicit

        expect(everyLadder).toEqual(expectedForEvery(expected))

        if (ladder === undefined) return

        expect(ladder[0]).toBe(source)
        expect(ladder.at(-1)).toBe(target)
        expect(ladder.length - 1).toBe(oracleDistance(dictionary, source, target))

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
        const everyDistribution = answers(dictionary, (graph) => ladderDistribution(graph, source))
        const profile: LadderDistribution = everyDistribution.implicit

        expect(everyDistribution).toEqual(
          expectedForEvery({
            counts: oracle.counts,
            maxDistance: oracle.maxDistance,
            unreachable: oracle.unreachable,
          }),
        )
        expect(profile.maxDistance).toBe(oracle.maxDistance)
        expect(profile.unreachable).toBe(oracle.unreachable)
      }),
    )
  })

  it('reaches a word from itself in one step, on every representation', () => {
    fc.assert(
      fc.property(smallDictionaries, (dictionary) => {
        const source = dictionary.words[0]

        expect(answers(dictionary, (graph) => shortestLadder(graph, { from: source, to: source }))).toEqual(
          expectedForEvery([source]),
        )
      }),
    )
  })
})

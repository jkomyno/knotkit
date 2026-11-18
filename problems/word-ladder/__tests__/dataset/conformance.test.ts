import { connectedComponents } from '@knotkit/graph'
import { splitmix32, uniformInt } from '@knotkit/prng'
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
import { oneLetterApart } from '../support/dictionaries'
import { loadFixtures } from '../support/fixtures'
import { oracleDistance, oracleDistribution, oracleFacts, oracleLadder } from '../support/oracle'

/** The figures the words graph is documented to have. Edge and component counts cited in the README. */
const WORD_COUNT = 5_757
const EDGE_COUNT = 14_135
const COMPONENT_COUNT = 853
const LARGEST_COMPONENT = 4_493
const ISOLATED_WORDS = 671

/** Fixed budget and seed, so the sweep is reproducible and never runs until a timeout. */
const SEED = 20_261_117
const SAMPLE_SIZE = 24

const dictionary: WordDictionary = loadFixtures()[0].load()
const REPRESENTATIONS: ReadonlyArray<readonly [WordGraphKind, WordGraph]> = layoutRows(
  WORD_GRAPH_KINDS,
  WORD_GRAPH_LAYOUTS,
).map(([kind, factory]) => [kind, factory(dictionary)] as const)

/** The words of the component holding `chaos`, which is the largest one. Analysis, not a timed query. */
const giantComponent: readonly string[] = (() => {
  const { component } = connectedComponents(REPRESENTATIONS[0][1].adjacency)
  const label = component[dictionary.indexOf('chaos')]

  return dictionary.words.filter((_word, vertex) => component[vertex] === label)
})()

/** A seeded sample of word pairs inside the giant component, drawn once at module scope. */
const SAMPLE_PAIRS: ReadonlyArray<readonly [string, string]> = (() => {
  const random = splitmix32(SEED)

  return Array.from({ length: SAMPLE_SIZE }, () => {
    const from = giantComponent[uniformInt(random, giantComponent.length)]
    const to = giantComponent[uniformInt(random, giantComponent.length)]

    return [from, to] as const
  })
})()

function everyRepresentation<T>(compute: (graph: WordGraph) => T): T[] {
  return REPRESENTATIONS.map(([, graph]) => compute(graph))
}

describe('the SGB words graph', () => {
  it('holds every five-letter word Knuth ships', () => {
    expect(dictionary.size).toBe(WORD_COUNT)
    expect(dictionary.wordLength).toBe(5)
  })

  it('reports the documented edge count on every representation', () => {
    for (const count of everyRepresentation((graph) => edgeCount(graph.adjacency))) {
      expect(count).toBe(EDGE_COUNT)
    }
  })

  it('reports the documented component count, largest component, and isolated words on every representation', () => {
    for (const sizes of everyRepresentation((graph) => componentSizes(graph.adjacency))) {
      expect(sizes.length).toBe(COMPONENT_COUNT)
      expect(sizes[0]).toBe(LARGEST_COMPONENT)
      expect(sizes.filter((size) => size === 1).length).toBe(ISOLATED_WORDS)
      expect([...sizes].toSorted((left, right) => right - left)).toEqual([...sizes])
    }
  })

  it('agrees with the brute-force pairwise scan on the shape of the graph', () => {
    const facts = oracleFacts(dictionary)

    expect(facts).toEqual({
      edgeCount: EDGE_COUNT,
      componentCount: COMPONENT_COUNT,
      largestComponent: LARGEST_COMPONENT,
      isolated: ISOLATED_WORDS,
    })
  })

  it.each([
    { from: 'chaos', to: 'order', distance: 12 },
    { from: 'nodes', to: 'graph', distance: 9 },
  ])(
    'returns the ladder the pairwise scan returns for $from to $to, on every representation',
    ({ from, to, distance }) => {
      const expected = oracleLadder(dictionary, from, to)

      expect(expected?.length).toBe(distance + 1)

      for (const ladder of everyRepresentation((graph) => shortestLadder(graph, { from, to }))) {
        expect(ladder).toEqual(expected)
        expect(ladder?.length).toBe(distance + 1)
        expect(ladder?.[0]).toBe(from)
        expect(ladder?.at(-1)).toBe(to)

        for (let index = 1; index < (ladder?.length ?? 0); index += 1) {
          expect(oneLetterApart(ladder?.[index - 1] ?? '', ladder?.[index] ?? '')).toBe(true)
        }
      }
    },
  )

  it('reports no ladder between two words the graph keeps apart', () => {
    for (const ladder of everyRepresentation((graph) => shortestLadder(graph, { from: 'pound', to: 'marks' }))) {
      expect(ladder).toBeUndefined()
    }
  })

  it('agrees with the brute-force pairwise scan on where no ladder reaches', () => {
    expect(oracleDistance(dictionary, 'pound', 'marks')).toBe(-1)
    expect(oracleDistance(dictionary, 'chaos', 'order')).toBe(12)
  })

  it('counts the distance profile the pairwise scan counts from chaos, on every representation', () => {
    const oracle = oracleDistribution(dictionary, 'chaos')
    const profiles: LadderDistribution[] = everyRepresentation((graph) => ladderDistribution(graph, 'chaos'))
    const [profile] = profiles

    for (const answer of profiles) {
      expect(answer).toEqual(profile)
    }
    expect([...profile.counts]).toEqual([...oracle.counts])
    expect(profile.maxDistance).toBe(oracle.maxDistance)
    expect(profile.unreachable).toBe(oracle.unreachable)
    expect([...profile.counts].reduce((total, count) => total + count, 0)).toBe(LARGEST_COMPONENT)
    expect(profile.unreachable).toBe(WORD_COUNT - LARGEST_COMPONENT)
    expect(profile.maxDistance).toBe(18)
  })

  it('agrees across representations on a seeded sample of ladders', () => {
    for (const [from, to] of SAMPLE_PAIRS) {
      const [first, ...rest] = everyRepresentation((graph) => shortestLadder(graph, { from, to }))

      expect(first).toBeDefined()

      for (const ladder of rest) {
        expect(ladder).toEqual(first)
      }
    }
  })
})

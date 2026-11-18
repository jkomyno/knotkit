import { type Adjacency, GRAPH_LAYOUTS } from '@knotkit/graph'
import { layoutRows } from '@knotkit/testing'
import {
  WORD_GRAPH_KINDS,
  WORD_GRAPH_LAYOUTS,
  type WordGraph,
  componentSizes,
  edgeCount,
  implicitWordGraph,
  ladderDistribution,
  parseWords,
  shortestLadder,
} from 'src'

const dictionary = parseWords('cat\ncot\ncog\ndog\ndot\ngot\nbat\nzzz\n')
const graph = implicitWordGraph(dictionary)

describe('shortestLadder', () => {
  it('returns both ends and the fewest hops between them', () => {
    expect(shortestLadder(graph, { from: 'cat', to: 'dog' })).toEqual(['cat', 'cot', 'cog', 'dog'])
  })

  it('returns a one-word ladder from a word to itself', () => {
    expect(shortestLadder(graph, { from: 'dog', to: 'dog' })).toEqual(['dog'])
  })

  it('returns undefined when no ladder joins the two words', () => {
    expect(shortestLadder(graph, { from: 'cat', to: 'zzz' })).toBeUndefined()
  })

  it('returns a one-word ladder from an isolated word to itself', () => {
    expect(shortestLadder(graph, { from: 'zzz', to: 'zzz' })).toEqual(['zzz'])
  })

  it.each(layoutRows(WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS))(
    'names words with the dictionary the graph was built over, not one of the same size: %s',
    (_kind, factory) => {
      // `cat` and `cot` are one letter apart, `cat` and `dog` three, and both
      // lists number two words, so only the bound dictionary tells them apart.
      const bound = factory(parseWords('cat\ncot\n'))
      const sameSize = parseWords('cat\ndog\n')

      expect(shortestLadder(bound, { from: 'cat', to: 'cot' })).toEqual(['cat', 'cot'])
      expect(() => shortestLadder(bound, { from: 'cat', to: sameSize.words[1] })).toThrowError(
        expect.objectContaining({ code: 'UNKNOWN_WORD' }),
      )
      expect([...ladderDistribution(bound, 'cat').counts]).toEqual([1, 1])
      expect(() => ladderDistribution(bound, sameSize.words[1])).toThrowError(
        expect.objectContaining({ code: 'UNKNOWN_WORD' }),
      )
    },
  )

  it('surfaces a hand-built graph over a dictionary of another size as a vertex count mismatch', () => {
    const mismatched: WordGraph = { ...graph, dictionary: parseWords('cat\ncot\n') }

    expect(() => shortestLadder(mismatched, { from: 'cat', to: 'cot' })).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-word-ladder',
        _tag: 'InvalidInputError',
        code: 'VERTEX_COUNT_MISMATCH',
      }),
    )
    expect(() => ladderDistribution(mismatched, 'cat')).toThrowError(
      expect.objectContaining({ code: 'VERTEX_COUNT_MISMATCH' }),
    )
  })

  it('surfaces an unknown word as an unknown word', () => {
    expect(() => shortestLadder(graph, { from: 'cow', to: 'dog' })).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-word-ladder',
        _tag: 'InvalidInputError',
        code: 'UNKNOWN_WORD',
      }),
    )
    expect(() => shortestLadder(graph, { from: 'cat', to: 'cow' })).toThrowError(
      expect.objectContaining({ code: 'UNKNOWN_WORD' }),
    )
  })
})

describe('ladderDistribution', () => {
  it('counts the words at each distance from the source', () => {
    const distribution = ladderDistribution(graph, 'cat')

    // cat is 0 hops from itself, cot and bat are 1 away, and dog is the only word 3 away.
    expect([...distribution.counts]).toEqual([1, 2, 3, 1])
    expect(distribution.maxDistance).toBe(3)
    expect(distribution.unreachable).toBe(1)
  })

  it('counts every other word as unreachable from an isolated word', () => {
    const distribution = ladderDistribution(graph, 'zzz')

    expect([...distribution.counts]).toEqual([1])
    expect(distribution.maxDistance).toBe(0)
    expect(distribution.unreachable).toBe(dictionary.size - 1)
  })

  it('surfaces an unknown source as an unknown word', () => {
    expect(() => ladderDistribution(graph, 'cow')).toThrowError(
      expect.objectContaining({ _tag: 'InvalidInputError', code: 'UNKNOWN_WORD' }),
    )
  })
})

describe('componentSizes', () => {
  it('lists the component sizes largest first', () => {
    expect([...componentSizes(graph.adjacency)]).toEqual([7, 1])
  })

  it('reports one component of size one for a single word', () => {
    const lone = parseWords('cat\n')

    expect([...componentSizes(implicitWordGraph(lone).adjacency)]).toEqual([1])
  })

  it('reports no component for a graph with no vertices', () => {
    const empty: Adjacency = { vertexCount: 0, directed: false, forEachNeighbor: (): void => {} }

    expect([...componentSizes(empty)]).toEqual([])
  })

  it('surfaces a directed graph as a direction the algorithm refuses', () => {
    const directed = GRAPH_LAYOUTS['adjacency-list']({
      vertexCount: 2,
      directed: true,
      weighted: false,
      edges: [[0, 1]],
    })

    expect(() => componentSizes(directed)).toThrowError(expect.objectContaining({ code: 'UNDIRECTED_GRAPH_REQUIRED' }))
  })
})

describe('edgeCount', () => {
  it('counts each undirected edge once', () => {
    expect(edgeCount(graph.adjacency)).toBe(8)
  })

  it('counts a self-loop once rather than halving it', () => {
    const looped = GRAPH_LAYOUTS['adjacency-list']({
      vertexCount: 2,
      directed: false,
      weighted: false,
      selfLoops: true,
      edges: [
        [0, 1],
        [0, 0],
      ],
    })

    expect(edgeCount(looped)).toBe(2)
  })

  it('counts a directed graph by its sources', () => {
    const directed = GRAPH_LAYOUTS['adjacency-list']({
      vertexCount: 3,
      directed: true,
      weighted: false,
      edges: [
        [0, 1],
        [0, 2],
        [1, 2],
      ],
    })

    expect(edgeCount(directed)).toBe(3)
  })

  it('reports no edge for a dictionary of one word', () => {
    expect(edgeCount(implicitWordGraph(parseWords('cat\n')).adjacency)).toBe(0)
  })
})

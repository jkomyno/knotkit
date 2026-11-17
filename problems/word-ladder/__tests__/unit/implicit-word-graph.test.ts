import { type WordDictionary, edgeCount, implicitWordGraph, parseWords } from 'src'
import { oracleNeighbors } from '../support/oracle'

const dictionary: WordDictionary = parseWords('cat\ncot\ncog\ndog\ndot\ngot\nbat\nzzz\n')

function neighborsOf(words: WordDictionary, vertex: number): number[] {
  const neighbors: number[] = []

  implicitWordGraph(words).forEachNeighbor(vertex, (neighbor) => neighbors.push(neighbor))

  return neighbors
}

describe('implicitWordGraph', () => {
  it('reports the implicit kind over an undirected graph', () => {
    const graph = implicitWordGraph(dictionary)

    expect(graph.kind).toBe('implicit')
    expect(graph.vertexCount).toBe(dictionary.size)
    expect(graph.directed).toBe(false)
  })

  it('freezes the record', () => {
    expect(Object.isFrozen(implicitWordGraph(dictionary))).toBe(true)
  })

  it('generates the words one letter away, in ascending vertex id', () => {
    // "cat" reaches "bat" (id 6) and "cot" (id 1), and "cog" and "dot" are two letters away.
    expect(neighborsOf(dictionary, 0)).toEqual([1, 6])
    expect(neighborsOf(dictionary, 1)).toEqual([0, 2, 4, 5])
  })

  it('leaves a word with no one-letter neighbour isolated', () => {
    expect(neighborsOf(dictionary, 7)).toEqual([])
  })

  it('never reports the vertex itself, which shares its own wildcard buckets', () => {
    for (let vertex = 0; vertex < dictionary.size; vertex += 1) {
      expect(neighborsOf(dictionary, vertex)).not.toContain(vertex)
    }
  })

  it('agrees with the pairwise scan on every row', () => {
    for (let vertex = 0; vertex < dictionary.size; vertex += 1) {
      expect(neighborsOf(dictionary, vertex)).toEqual([...oracleNeighbors(dictionary, vertex)])
    }
  })

  it('counts every edge once without storing one', () => {
    expect(edgeCount(implicitWordGraph(dictionary))).toBe(8)
  })

  it('surfaces an out-of-range vertex as an invalid vertex', () => {
    expect(() => neighborsOf(dictionary, 8)).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-word-ladder',
        _tag: 'InvalidInputError',
        code: 'INVALID_VERTEX',
      }),
    )
    expect(() => neighborsOf(dictionary, -1)).toThrowError(/requires a vertex in 0 … 7/)
  })

  it('keeps a row intact when its visitor walks another row', () => {
    const graph = implicitWordGraph(dictionary)
    const outer: number[] = []

    graph.forEachNeighbor(1, (neighbor) => {
      outer.push(neighbor)
      graph.forEachNeighbor(neighbor, () => {})
    })

    expect(outer).toEqual([0, 2, 4, 5])
  })

  it('surfaces a record that is not one same-length word list as an invalid dictionary', () => {
    const mismatched: WordDictionary = { ...dictionary, wordLength: 5 }

    expect(() => implicitWordGraph(mismatched)).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-word-ladder',
        _tag: 'InvalidInputError',
        code: 'INVALID_DICTIONARY',
      }),
    )
  })

  it('builds an empty graph from a dictionary of one word', () => {
    const lone = implicitWordGraph(parseWords('cat\n'))
    const neighbors: number[] = []

    lone.forEachNeighbor(0, (neighbor) => neighbors.push(neighbor))

    expect(neighbors).toEqual([])
    expect(lone.vertexCount).toBe(1)
  })
})

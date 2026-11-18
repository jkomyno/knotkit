import { type WordDictionary, edgeCount, implicitWordGraph, parseWords } from 'src'
import { oracleNeighbors } from '../support/oracle'

const dictionary: WordDictionary = parseWords('cat\ncot\ncog\ndog\ndot\ngot\nbat\nzzz\n')

function neighborsOf(words: WordDictionary, vertex: number): number[] {
  const neighbors: number[] = []

  implicitWordGraph(words).adjacency.forEachNeighbor(vertex, (neighbor) => neighbors.push(neighbor))

  return neighbors
}

describe('implicitWordGraph', () => {
  it('reports the implicit kind over an undirected graph', () => {
    const graph = implicitWordGraph(dictionary)

    expect(graph.kind).toBe('implicit')
    expect(graph.dictionary).toBe(dictionary)
    expect(graph.adjacency.vertexCount).toBe(dictionary.size)
    expect(graph.adjacency.directed).toBe(false)
  })

  it('freezes the record and its adjacency', () => {
    const graph = implicitWordGraph(dictionary)

    expect(Object.isFrozen(graph)).toBe(true)
    expect(Object.isFrozen(graph.adjacency)).toBe(true)
  })

  it('generates the words one letter away, in ascending vertex id', () => {
    // "cat" reaches "bat" (id 6) and "cot" (id 1), and "cog" and "dot" are two letters away.
    expect(neighborsOf(dictionary, 0)).toEqual([1, 6])
    expect(neighborsOf(dictionary, 1)).toEqual([0, 2, 4, 5])
  })

  it('reads the final bucket when its end offset reaches 65,536', () => {
    // Every position in this Cartesian product has alternatives, including the last bucket.
    const words: string[] = []
    for (const a of 'abcdefghijklmnop') {
      for (const b of 'abcdefghijklmnop') {
        for (const c of 'abcdefgh') {
          for (const d of 'abcdefgh') words.push(a + b + c + d)
        }
      }
    }
    const wide = parseWords(words.join('\n'))
    const last = wide.size - 1

    expect(neighborsOf(wide, last)).toEqual(oracleNeighbors(wide, last))
  })

  it('keeps distinct wildcard keys above 65,535', () => {
    // Doubling each letter makes every mask unique. A final one-letter edit shares a high-numbered key.
    const words = Array.from({ length: 8193 }, (_, id) => {
      const letters = id.toString(16).padStart(4, '0')
      return Array.from(letters, (digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)).repeat(2)).join('')
    })
    const last = words.length
    words.push(words[last - 1].slice(0, -1) + 'z')
    const wide = parseWords(words.join('\n'))

    expect(neighborsOf(wide, last)).toEqual([last - 1])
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
    expect(edgeCount(implicitWordGraph(dictionary).adjacency)).toBe(8)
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

    graph.adjacency.forEachNeighbor(1, (neighbor) => {
      outer.push(neighbor)
      graph.adjacency.forEachNeighbor(neighbor, () => {})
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

    lone.adjacency.forEachNeighbor(0, (neighbor) => neighbors.push(neighbor))

    expect(neighbors).toEqual([])
    expect(lone.adjacency.vertexCount).toBe(1)
  })
})

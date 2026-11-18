import { GRAPH_KINDS } from '@knotkit/graph'
import { layoutRows } from '@knotkit/testing'
import { WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS, adjacencyMatrixWordGraph, parseWords } from 'src'

const dictionary = parseWords('cat\ncot\ncog\ndog\ndot\ngot\nbat\nzzz\n')

describe('WORD_GRAPH_LAYOUTS', () => {
  it('keys every representation the enumeration names, in enum order', () => {
    expect(Object.keys(WORD_GRAPH_LAYOUTS)).toEqual([...WORD_GRAPH_KINDS])
  })

  it('enumerates the implicit representation before the stored layouts of @knotkit/graph', () => {
    expect([...WORD_GRAPH_KINDS]).toEqual(['implicit', ...GRAPH_KINDS])
  })

  it('freezes the table and the enumeration', () => {
    expect(Object.isFrozen(WORD_GRAPH_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(WORD_GRAPH_KINDS)).toBe(true)
  })

  it.each(layoutRows(WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS))(
    'builds the representation it is keyed by: %s',
    (kind, factory) => {
      const graph = factory(dictionary)

      expect(graph.kind).toBe(kind)
      expect(graph.dictionary).toBe(dictionary)
      expect(graph.adjacency.vertexCount).toBe(dictionary.size)
      expect(graph.adjacency.directed).toBe(false)
      expect(Object.isFrozen(graph)).toBe(true)
    },
  )

  it.each(layoutRows(WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS))(
    'reports every edge of an unweighted graph with weight 1: %s',
    (kind, factory) => {
      const { adjacency } = factory(dictionary)
      const weights: number[] = []

      for (let vertex = 0; vertex < adjacency.vertexCount; vertex += 1) {
        adjacency.forEachNeighbor(vertex, (_neighbor, weight) => weights.push(weight))
      }

      expect(weights.length).toBe(16)
      expect(weights.every((weight) => weight === 1)).toBe(true)
    },
  )
})

describe('adjacencyMatrixWordGraph', () => {
  it('surfaces a dictionary whose matrix would pass the byte ceiling as the layout capacity error', () => {
    // 47,000 distinct four-letter words, counted in base 26 from `aaaa`: one
    // bit per pair is about 276 MB, past the 256 MiB the layout allows.
    const words = Array.from({ length: 47_000 }, (_, index) => {
      let word = ''

      for (let rest = index, position = 0; position < 4; position += 1, rest = Math.floor(rest / 26)) {
        word = String.fromCharCode(97 + (rest % 26)) + word
      }

      return word
    })

    expect(() => adjacencyMatrixWordGraph(parseWords(words.join('\n')))).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/graph',
        _tag: 'InvalidInputError',
        code: 'MAX_CAPACITY_EXCEEDED',
      }),
    )
  })
})

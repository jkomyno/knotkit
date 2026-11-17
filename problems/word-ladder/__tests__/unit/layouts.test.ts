import { GRAPH_KINDS } from '@knotkit/graph'
import { layoutRows } from '@knotkit/testing'
import { WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS, parseWords } from 'src'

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
      expect(graph.vertexCount).toBe(dictionary.size)
      expect(graph.directed).toBe(false)
    },
  )
})

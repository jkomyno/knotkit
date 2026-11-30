import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { MstInvalidInputError, boruvka, randomGraph } from 'src'

describe('randomGraph', () => {
  it('draws the requested number of vertices and edges', () => {
    const graph = randomGraph(50, 200, splitmix32(1))

    expect(graph.vertexCount).toBe(50)
    expect(graph.edgeCount).toBe(200)
    expect(graph.offsets[50]).toBe(400)
  })

  it('draws a connected graph', () => {
    expect(() => boruvka(randomGraph(300, 299, splitmix32(2)))).not.toThrow()
  })

  it('reproduces the same graph from the same seed', () => {
    expect(randomGraph(40, 90, splitmix32(5))).toEqual(randomGraph(40, 90, splitmix32(5)))
  })

  it.each([
    [0, 0],
    [1.5, 3],
    [10, 8],
  ])('throws INVALID_GRAPH_SIZE for %s vertices and %s edges', (vertexCount, edgeCount) => {
    expect(() => randomGraph(vertexCount, edgeCount, splitmix32(0))).toThrowError(
      expect.objectContaining({ code: 'INVALID_GRAPH_SIZE', constructor: MstInvalidInputError }),
    )
  })
})

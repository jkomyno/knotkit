import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { parseRoadNetwork, ROAD_NETWORK_ERROR_CODES, RoadNetworkParseError } from 'src'

const SAMPLE = ['c a road network', 'c', 'p sp 4 4', 'a 1 2 5', 'a 2 3 7', 'a 1 3 20', 'a 3 4 1'].join('\n')

describe('parseRoadNetwork', () => {
  it('keeps the 1-based labels and leaves vertex 0 isolated', () => {
    const network = parseRoadNetwork(SAMPLE)

    expect(network.vertexCount).toBe(5)
    expect(Array.from(network.sources)).toEqual([1, 2, 1, 3])
    expect(Array.from(network.targets)).toEqual([2, 3, 3, 4])
    expect(Array.from(network.weights)).toEqual([5, 7, 20, 1])
  })

  it('keeps repeated edges as separate columns entries', () => {
    const network = parseRoadNetwork(['p sp 2 3', 'a 1 2 9', 'a 1 2 4', 'a 1 2 9'].join('\n'))

    expect(network.sources.length).toBe(3)
    expect(Array.from(network.weights)).toEqual([9, 4, 9])
  })

  it('reads windows line endings, tabs, and repeated spaces the same way', () => {
    const network = parseRoadNetwork('c x\r\n\r\np\tsp  2   1\r\na\t1   2\t6\r\n')

    expect(network.vertexCount).toBe(3)
    expect(Array.from(network.weights)).toEqual([6])
  })

  it('accepts a comment block after the last edge', () => {
    const network = parseRoadNetwork(['p sp 2 1', 'a 1 2 3', 'c trailing note', 'c second note', ''].join('\n'))

    expect(network.sources.length).toBe(1)
  })

  it('parses a header with no edges', () => {
    const network = parseRoadNetwork('p sp 3 0')

    expect(network.vertexCount).toBe(4)
    expect(network.sources.length).toBe(0)
  })

  it('freezes the result so a caller cannot replace a column', () => {
    expect(Object.isFrozen(parseRoadNetwork(SAMPLE))).toBe(true)
  })

  it.each([
    ['empty text', ''],
    ['only comments', 'c nothing here\nc at all'],
    ['no header', 'a 1 2 3'],
    ['a header that is not the shortest-path format', 'p aux 2 1\na 1 2 3'],
    ['a missing edge count', 'p sp 2'],
    ['a non-integer vertex count', 'p sp two 1\na 1 2 3'],
    ['a negative vertex count', 'p sp -2 0'],
    ['a negative edge count', 'p sp 2 -1'],
    ['a header with a trailing token', 'p sp 2 1 extra\na 1 2 3'],
    ['a vertex count past the graph limit', 'p sp 2147483647 0'],
    ['an edge count the text cannot hold', 'p sp 2 900000000'],
    ['a header tag with no separator', 'psp 2 1\na 1 2 5'],
    ['an edge tag with no separator', 'p sp 2 1\na1 2 5'],
    ['an unknown line keyword', 'p sp 2 1\nd 1 2 3'],
    ['an edge line with two integers', 'p sp 2 1\na 1 2'],
    ['an edge line with a non-integer weight', 'p sp 2 1\na 1 2 4.5'],
    ['an edge line with a trailing token', 'p sp 2 1\na 1 2 3 4'],
    ['an endpoint below the first label', 'p sp 2 1\na 0 2 3'],
    ['an endpoint past the last label', 'p sp 2 1\na 1 3 3'],
    ['a self-loop', 'p sp 2 1\na 2 2 3'],
    ['fewer edges than the header declares', 'p sp 3 2\na 1 2 3'],
    ['more edges than the header declares', 'p sp 2 1\na 1 2 3\na 2 1 3'],
  ])('reports PARSE_ERROR for %s', (_case, text: string) => {
    expect(() => parseRoadNetwork(text)).toThrowError(
      expect.objectContaining({
        moduleName: '@knotkit/problem-road-network',
        _tag: 'ParseError',
        code: 'PARSE_ERROR',
      }),
    )
  })

  it('reports NEGATIVE_WEIGHT for an edge a Dijkstra search cannot walk', () => {
    expect(() => parseRoadNetwork('p sp 2 1\na 1 2 -4')).toThrowError(
      expect.objectContaining({
        moduleName: '@knotkit/problem-road-network',
        _tag: 'ParseError',
        code: 'NEGATIVE_WEIGHT',
      }),
    )
  })

  it('throws the exported concrete parse class, carrying its package and code', () => {
    const thrown = captureError(() => parseRoadNetwork(''))

    expect(thrown).toBeInstanceOf(RoadNetworkParseError)
    expect(thrown).toMatchObject({
      moduleName: '@knotkit/problem-road-network',
      _tag: 'ParseError',
      code: 'PARSE_ERROR',
    })
    expect(ROAD_NETWORK_ERROR_CODES).toEqual([
      'INVALID_VERTEX',
      'PARALLEL_EDGE',
      'INVALID_STOPS',
      'PARSE_ERROR',
      'NEGATIVE_WEIGHT',
    ])
  })

  it('bounds the declared edge count by the text after the header, not by comments before it', () => {
    const text = `c ${'x'.repeat(200)}\np sp 2 3\na 1 2 3`

    expect(() => parseRoadNetwork(text)).toThrowError(/more than the 7 characters after the header can describe/)
  })

  it('accepts the shortest edge records the bound allows, with no final line break', () => {
    const network = parseRoadNetwork('p sp 3 2\na 1 2 0\na 2 3 0')

    expect(Array.from(network.targets)).toEqual([2, 3])
  })

  it('names the line an error is on', () => {
    expect(() => parseRoadNetwork('p sp 2 2\na 1 2 3\na 2 2 3')).toThrowError(/line 3/)
  })
})

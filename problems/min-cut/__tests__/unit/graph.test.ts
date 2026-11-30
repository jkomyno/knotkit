import { describe, expect, it } from 'bun:test'
import { graphFromEdges, MinCutInvalidInputError, MinCutParseError, parseGraph } from 'src'

const INVALID_GRAPH_INPUTS: ReadonlyArray<
  readonly [vertexCount: number, edges: ReadonlyArray<readonly [number, number]>]
> = [
  [-1, []],
  [1.5, []],
  [2, [[-1, 1]]],
  [2, [[0, 2]]],
  [2, [[1, 1]]],
]

describe('graphFromEdges', () => {
  it('copies 0-based edges into aligned typed arrays and preserves parallel edges', () => {
    const edges: Array<readonly [number, number]> = [
      [0, 1],
      [0, 1],
      [1, 2],
    ]
    const graph = graphFromEdges(3, edges)

    edges[0] = [1, 2]

    expect(graph.vertexCount).toBe(3)
    expect(graph.edgeCount).toBe(3)
    expect(graph.edgeU).toBeInstanceOf(Int32Array)
    expect(graph.edgeV).toBeInstanceOf(Int32Array)
    expect([...graph.edgeU]).toEqual([0, 0, 1])
    expect([...graph.edgeV]).toEqual([1, 1, 2])
    expect(Object.isFrozen(graph)).toBe(true)
  })

  it.each(INVALID_GRAPH_INPUTS)(
    'rejects invalid construction with vertex count %s and edges %j',
    (vertexCount, edges) => {
      expect(() => graphFromEdges(vertexCount, edges)).toThrowError(
        expect.objectContaining({ _tag: 'InvalidInputError', code: 'INVALID_GRAPH' }),
      )
    },
  )

  it('uses its package-specific invalid-input error', () => {
    expect(() => graphFromEdges(2, [[0, 0]])).toThrow(MinCutInvalidInputError)
  })
})

describe('parseGraph', () => {
  it('parses a symmetric 1-based adjacency list into one edge per matched pair', () => {
    const graph = parseGraph('1 2 3\n2 1 3\n3 1 2\n')

    expect(graph.vertexCount).toBe(3)
    expect([...graph.edgeU]).toEqual([0, 0, 1])
    expect([...graph.edgeV]).toEqual([1, 2, 2])
  })

  it('accepts rows in any order and repeated whitespace', () => {
    expect(parseGraph('  2\t1  \r\n\r\n1  2\r\n')).toEqual(parseGraph('1 2\n2 1\n'))
  })

  it('preserves symmetric parallel-edge multiplicity', () => {
    const graph = parseGraph('1 2 2 2\n2 1 1 1\n')

    expect(graph.edgeCount).toBe(3)
    expect([...graph.edgeU]).toEqual([0, 0, 0])
    expect([...graph.edgeV]).toEqual([1, 1, 1])
  })

  it.each([
    ['', 'empty input'],
    ['1 2\n1 2\n', 'duplicate labels'],
    ['1 3\n2 1\n', 'out-of-range neighbour'],
    ['1 2 2\n2 1\n', 'asymmetric multiplicity'],
    ['1 1\n', 'self-loop'],
    ['1 two\n2 1\n', 'non-integer token'],
  ])('rejects %s (%s)', (text) => {
    expect(() => parseGraph(text)).toThrowError(expect.objectContaining({ _tag: 'ParseError', code: 'PARSE_ERROR' }))
  })

  it('names the offending line in token errors', () => {
    let thrown: unknown

    try {
      parseGraph('1 2\n2 1.5\n')
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(MinCutParseError)
    expect((thrown as MinCutParseError).message).toContain('line 2')
  })
})

import { type Graph, MstParseError, parseGraph } from 'src'

const fixturesUrl = new URL('../../fixtures/', import.meta.url)
const textDecoder = new TextDecoder()

/** Read one vendored fixture as text. */
function readFixture(name: string): string {
  const result = Bun.spawnSync({
    cmd: ['cat', Bun.fileURLToPath(new URL(name, fixturesUrl))],
    stdout: 'pipe',
    stderr: 'pipe',
  })
  if (result.exitCode !== 0) throw new Error(textDecoder.decode(result.stderr))
  return textDecoder.decode(result.stdout)
}

/** Collect `[target, weight]` for every CSR entry of `vertex`. */
function neighbours(graph: Graph, vertex: number): [number, number][] {
  const collected: [number, number][] = []

  for (let slot = graph.offsets[vertex]; slot < graph.offsets[vertex + 1]; slot += 1) {
    collected.push([graph.targets[slot], graph.weights[slot]])
  }

  return collected
}

/** Remove one occurrence of `[target, weight]`, returning `false` when absent. */
function takeOne(entries: [number, number][], target: number, weight: number): boolean {
  const index = entries.findIndex(([t, w]) => t === target && w === weight)

  if (index === -1) {
    return false
  }

  entries.splice(index, 1)
  return true
}

describe('parseGraph', () => {
  it('reads the header and the first edge of a vendored fixture', () => {
    const graph = parseGraph(readFixture('input_random_1_10.txt'))

    expect(graph.vertexCount).toBe(10)
    expect(graph.edgeCount).toBe(10)
    expect(graph.edgeU[0]).toBe(0)
    expect(graph.edgeV[0]).toBe(1)
    expect(graph.edgeW[0]).toBe(4211)
  })

  it('keeps negative weights signed', () => {
    const graph = parseGraph(readFixture('input_random_1_10.txt'))

    expect([...graph.edgeW]).toContain(-4401)
    expect([...graph.edgeW]).toContain(-9953)
  })

  it('retains the self-loop the fixture ends with rather than dropping it', () => {
    const graph = parseGraph(readFixture('input_random_1_10.txt'))
    const last = graph.edgeCount - 1

    expect(graph.edgeU[last]).toBe(1)
    expect(graph.edgeV[last]).toBe(1)
    expect(graph.edgeW[last]).toBe(2795)
    // Stored from both endpoints, which for a loop means twice at the same vertex.
    expect(neighbours(graph, 1).filter(([target, weight]) => target === 1 && weight === 2795)).toHaveLength(2)
  })

  it('retains parallel edges instead of deduplicating them', () => {
    const graph = parseGraph('2 2\n1 2 5\n1 2 9\n')

    expect(graph.edgeCount).toBe(2)
    expect([...graph.edgeW]).toEqual([5, 9])
    expect(neighbours(graph, 0)).toEqual([
      [1, 5],
      [1, 9],
    ])
  })

  it('builds a CSR view holding every edge from both endpoints', () => {
    const graph = parseGraph(readFixture('input_random_1_10.txt'))
    const remaining = Array.from({ length: graph.vertexCount }, (_unused, vertex) => neighbours(graph, vertex))

    for (let edge = 0; edge < graph.edgeCount; edge += 1) {
      const u = graph.edgeU[edge]
      const v = graph.edgeV[edge]
      const weight = graph.edgeW[edge]

      expect(takeOne(remaining[u], v, weight)).toBe(true)
      expect(takeOne(remaining[v], u, weight)).toBe(true)
    }

    expect(remaining.flat()).toEqual([])
  })

  it('produces non-decreasing offsets ending at twice the edge count', () => {
    const graph = parseGraph(readFixture('input_random_1_10.txt'))

    expect(graph.offsets).toHaveLength(graph.vertexCount + 1)
    expect(graph.offsets[0]).toBe(0)
    expect(graph.offsets[graph.vertexCount]).toBe(2 * graph.edgeCount)

    for (let vertex = 0; vertex < graph.vertexCount; vertex += 1) {
      expect(graph.offsets[vertex + 1]).toBeGreaterThanOrEqual(graph.offsets[vertex])
    }
  })

  it('parses identically across separator, line-ending, and trailing-newline variations', () => {
    const canonical = parseGraph('3 2\n1 2 7\n2 3 -8\n')
    const variants = ['3 2\r\n1 2 7\r\n2 3 -8\r\n', '3  2\n1   2    7\n2 3 -8', '\n3 2\n1 2 7\n2 3 -8\n\n\n']

    for (const variant of variants) {
      expect(parseGraph(variant)).toEqual(canonical)
    }
  })

  it('accepts a 0 0 header as an empty graph', () => {
    const graph = parseGraph('0 0\n')

    expect(graph.vertexCount).toBe(0)
    expect(graph.edgeCount).toBe(0)
    expect(graph.offsets).toHaveLength(1)
    expect(graph.targets).toHaveLength(0)
  })

  it('throws PARSE_ERROR when the header claims more edges than the file supplies', () => {
    expect(() => parseGraph('3 3\n1 2 7\n2 3 -8\n')).toThrowError(
      expect.objectContaining({ _tag: 'ParseError', code: 'PARSE_ERROR' }),
    )
  })

  it('throws PARSE_ERROR naming the offending line for a non-integer weight', () => {
    let thrown: unknown

    try {
      parseGraph('3 2\n1 2 7\n2 3 4.5\n')
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(MstParseError)
    expect((thrown as MstParseError).code).toBe('PARSE_ERROR')
    expect((thrown as MstParseError).message).toContain('line 3')
    expect((thrown as MstParseError).message).toContain('4.5')
  })

  it('throws PARSE_ERROR for a vertex id outside 1..n', () => {
    expect(() => parseGraph('2 1\n1 3 7\n')).toThrowError(expect.objectContaining({ code: 'PARSE_ERROR' }))
    expect(() => parseGraph('2 1\n0 2 7\n')).toThrowError(expect.objectContaining({ code: 'PARSE_ERROR' }))
  })

  it('throws PARSE_ERROR for a negative header count', () => {
    expect(() => parseGraph('-1 0\n')).toThrowError(expect.objectContaining({ code: 'PARSE_ERROR' }))
  })

  it('ignores tokens past the declared edge count', () => {
    expect(parseGraph('3 2\n1 2 7\n2 3 -8\n3 1 99\n')).toEqual(parseGraph('3 2\n1 2 7\n2 3 -8\n'))
  })
})

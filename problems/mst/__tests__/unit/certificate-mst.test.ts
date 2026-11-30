import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { CERTIFICATE_PARAMETERS, type CertificateStats, boruvka, certificateMst, randomGraph } from 'src'
import { SQUARE_EDGES, SQUARE_MST_EDGES, fixtureGraph, graphOf, isSpanningTree, treeEdges } from './helpers/graphs'

const random = splitmix32(1)

describe('certificateMst', () => {
  it('reproduces the vendored expected weight for input_random_1_10', () => {
    expect(certificateMst(fixtureGraph('input_random_1_10.txt'), { random }).weight).toBe(-7430)
  })

  it('finds the unique minimum spanning tree of the square fixture', () => {
    const result = certificateMst(graphOf(4, SQUARE_EDGES), { random })

    expect(result.weight).toBe(6)
    expect(treeEdges(result)).toEqual<unknown>(SQUARE_MST_EDGES)
  })

  it('returns some spanning tree when every weight ties', () => {
    const graph = graphOf(5, [
      [1, 2, 7],
      [2, 3, 7],
      [3, 4, 7],
      [4, 5, 7],
      [5, 1, 7],
      [1, 3, 7],
    ])
    const result = certificateMst(graph, { random })

    expect(result.weight).toBe(28)
    expect(isSpanningTree(graph, result)).toBe(true)
  })

  it('ignores self-loops and the heavier of two parallel edges', () => {
    const graph = graphOf(3, [
      [1, 2, 4],
      [2, 3, 5],
      [2, 2, -100],
      [1, 2, 1],
    ])

    expect(certificateMst(graph, { random }).weight).toBe(6)
  })

  it('throws DISCONNECTED_GRAPH for a two-component graph', () => {
    expect(() =>
      certificateMst(
        graphOf(4, [
          [1, 2, 1],
          [3, 4, 1],
        ]),
        { random },
      ),
    ).toThrowError(expect.objectContaining({ code: 'DISCONNECTED_GRAPH' }))
  })

  it('throws EMPTY_GRAPH for a graph with no vertices', () => {
    expect(() => certificateMst(graphOf(0, []), { random })).toThrowError(
      expect.objectContaining({ code: 'EMPTY_GRAPH' }),
    )
  })

  it('returns a weightless single-vertex tree', () => {
    expect(certificateMst(graphOf(1, []), { random }).weight).toBe(0)
  })

  it('projects edges into child certificate calls on a dense graph', () => {
    const graph = randomGraph(2000, 64_000, splitmix32(11))

    let stats: CertificateStats | undefined

    const result = certificateMst(graph, { random, onStats: (reported) => (stats = reported) })

    expect(result.weight).toBe(boruvka(graph).weight)
    expect(stats!.deepestLevel).toBeGreaterThanOrEqual(2)
    expect(stats!.projectedEdges).toBeGreaterThan(0)
    expect(stats!.filteredEdges).toBeGreaterThan(graph.edgeCount / 2)
  })

  it('halves the edges at every outer level, as Theorem 4.1 requires', () => {
    const graph = randomGraph(4000, 64_000, splitmix32(4000))

    let stats: CertificateStats | undefined

    certificateMst(graph, { random, onStats: (reported) => (stats = reported) })

    expect(stats!.shrink.length).toBeGreaterThan(0)
    expect(Math.max(...stats!.shrink)).toBeLessThanOrEqual(0.5)
  })

  it('makes fewer comparisons than Borůvka on a dense graph', () => {
    const graph = randomGraph(4000, 64_000, splitmix32(4000))

    let certificate = 0
    let contraction = 0

    certificateMst(graph, { random, onStats: ({ comparisons }) => (certificate = comparisons) })
    boruvka(graph, { onStats: ({ comparisons }) => (contraction = comparisons) })

    expect(certificate).toBeLessThan(contraction)
  })

  it('runs Algorithm 2 with the package constants when no parameters are given', () => {
    const graph = randomGraph(500, 4000, splitmix32(3))

    let defaults: CertificateStats | undefined
    let explicit: CertificateStats | undefined

    certificateMst(graph, { random: splitmix32(9), onStats: (reported) => (defaults = reported) })
    certificateMst(graph, {
      random: splitmix32(9),
      parameters: CERTIFICATE_PARAMETERS,
      onStats: (reported) => (explicit = reported),
    })

    expect(defaults).toEqual(explicit)
  })
})

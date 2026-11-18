import { GRAPH_KINDS } from '@knotkit/graph'
import { layoutRows } from '@knotkit/testing'
import { layoutsFor, ROAD_NETWORK_PRESETS } from 'src'

/**
 * The largest vertex count one weighted `Float64Array` cell per vertex pair
 * covers under `GRAPH_MAX_MATRIX_BYTES`. Pinned rather than recomputed, so a
 * change to the graph package's cap fails here instead of silently shrinking
 * the sweep and leaving the README's figure stale.
 */
const WEIGHTED_MATRIX_VERTEX_LIMIT = 5_792

const ROME_VERTEX_COUNT = 3_354
const NEW_YORK_VERTEX_COUNT = 264_347

describe('road network presets', () => {
  it('names every layout the graph package ships, under its own kind', () => {
    expect(Object.keys(ROAD_NETWORK_PRESETS)).toEqual([...GRAPH_KINDS])
  })

  it.each(layoutRows(GRAPH_KINDS, ROAD_NETWORK_PRESETS))(
    '%s builds a graph that reports its own kind',
    (kind, layout) => {
      const graph = layout.build({ vertexCount: 2, directed: true, weighted: true, edges: [[0, 1, 3]] })

      expect(layout.kind).toBe(kind)
      expect(graph.kind).toBe(kind)
      expect(graph.edgeCount).toBe(1)
    },
  )

  it('states the matrix bound the README quotes', () => {
    expect(ROAD_NETWORK_PRESETS['adjacency-matrix'].maxWeightedVertexCount).toBe(WEIGHTED_MATRIX_VERTEX_LIMIT)
  })

  it('freezes the table so a caller cannot swap a layout at runtime', () => {
    expect(Object.isFrozen(ROAD_NETWORK_PRESETS)).toBe(true)

    for (const kind of GRAPH_KINDS) {
      expect(Object.isFrozen(ROAD_NETWORK_PRESETS[kind])).toBe(true)
    }
  })
})

describe('layoutsFor', () => {
  it('keeps the sweep in the table order', () => {
    const kinds = layoutsFor({ vertexCount: ROME_VERTEX_COUNT, hasParallelEdges: true }).map(({ kind }) => kind)
    const positions = kinds.map((kind) => GRAPH_KINDS.indexOf(kind))

    expect(positions).toEqual(positions.toSorted((left, right) => left - right))
  })

  it('keeps every layout for a small simple network', () => {
    expect(layoutsFor({ vertexCount: ROME_VERTEX_COUNT, hasParallelEdges: false })).toHaveLength(3)
  })

  it('drops exactly the layouts that cannot store a second copy of an edge', () => {
    const kept = layoutsFor({ vertexCount: ROME_VERTEX_COUNT, hasParallelEdges: true }).map(({ kind }) => kind)
    const repeated = Object.values(ROAD_NETWORK_PRESETS)
      .filter(({ holdsParallelEdges }) => holdsParallelEdges)
      .map(({ kind }) => kind)

    expect(kept).toEqual(repeated)
    expect(kept.length).toBeLessThan(Object.keys(ROAD_NETWORK_PRESETS).length)
  })

  it('drops the layout whose weighted cells cannot hold New York', () => {
    const newYork = layoutsFor({ vertexCount: NEW_YORK_VERTEX_COUNT, hasParallelEdges: false })

    expect(newYork.map(({ kind }) => kind)).not.toContain('adjacency-matrix')
    expect(newYork.map(({ kind }) => kind)).toEqual(['compressed-sparse-row', 'adjacency-list'])
  })

  it.each([1.5, -1, Number.NaN, Infinity, 2 ** 31])('selects no layout for the vertex count %s', (vertexCount) => {
    expect(layoutsFor({ vertexCount, hasParallelEdges: false })).toEqual([])
  })

  it('keeps the layout that fits New York at exactly its weighted vertex limit, and drops it one vertex later', () => {
    expect(layoutsFor({ vertexCount: WEIGHTED_MATRIX_VERTEX_LIMIT, hasParallelEdges: false })).toHaveLength(3)
    expect(layoutsFor({ vertexCount: WEIGHTED_MATRIX_VERTEX_LIMIT + 1, hasParallelEdges: false })).toHaveLength(2)
  })
})

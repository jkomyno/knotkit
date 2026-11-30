import { describe, expect, it } from 'bun:test'
import { __GRAPH_LAYOUTS, GRAPH_KINDS } from 'knotkit/graph'
import { METRIC_TSP_GRAPH_PRESETS } from 'src'
import { buildInstance, SQUARE } from '../support/instances'

describe('METRIC_TSP_GRAPH_PRESETS', () => {
  it('keys every layout by the kind in GRAPH_KINDS order', () => {
    expect(Object.keys(METRIC_TSP_GRAPH_PRESETS)).toEqual([...GRAPH_KINDS])
  })

  it('is the __GRAPH_LAYOUTS record itself, so a new layout needs no second edit', () => {
    expect(METRIC_TSP_GRAPH_PRESETS).toBe(__GRAPH_LAYOUTS)
  })

  it('binds each kind to the factory knotkit/graph exports for it', () => {
    for (const kind of GRAPH_KINDS) {
      expect(METRIC_TSP_GRAPH_PRESETS[kind]).toBe(__GRAPH_LAYOUTS[kind])
    }
  })

  it.each(GRAPH_KINDS)('builds a complete weighted undirected graph for %s', (kind) => {
    const instance = buildInstance(SQUARE, 'euclidean', kind)

    expect(instance.graph.kind).toBe(kind)
    expect(instance.graph.vertexCount).toBe(4)
    expect(instance.graph.edgeCount).toBe(6)
    expect(instance.graph.directed).toBe(false)
    expect(instance.graph.weighted).toBe(true)
    expect(instance.graph.forEachNeighbor).toBeTypeOf('function')
  })

  it('freezes the table so a caller cannot swap a layout at runtime', () => {
    expect(Object.isFrozen(METRIC_TSP_GRAPH_PRESETS)).toBe(true)
  })
})

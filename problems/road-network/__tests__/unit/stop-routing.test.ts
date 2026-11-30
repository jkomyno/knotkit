import { describe, expect, it } from 'bun:test'
import { compressedSparseRowGraph } from 'knotkit/graph'
import { captureError } from 'knotkit/testing'
import { shortestStopTour, stopDistanceTable } from '../../src/stop-routing'

describe('stop routing', () => {
  const graph = compressedSparseRowGraph({
    vertexCount: 4,
    directed: true,
    weighted: true,
    edges: [
      [0, 1, 1],
      [1, 2, 1],
      [2, 0, 1],
    ],
  })

  it('keeps the direction of each leg when choosing the tour', () => {
    const table = stopDistanceTable(graph, [0, 2, 1], 'multi-target')

    expect(table.distances).toStrictEqual(Float64Array.of(0, 2, 1, 1, 0, 2, 2, 1, 0))
    expect(shortestStopTour(table)).toEqual({ route: [0, 1, 2, 0], distance: 3 })
  })

  it('returns no tour when a stop is unreachable', () => {
    const table = stopDistanceTable(graph, [0, 3, 1], 'multi-target')

    expect(table.distances[1]).toBe(Infinity)
    expect(shortestStopTour(table)).toBeUndefined()
  })

  it('rejects a duplicate stop or one outside the graph', () => {
    expect(captureError(() => stopDistanceTable(graph, [0, 0], 'multi-target'))).toMatchObject({
      code: 'INVALID_STOPS',
    })
    expect(captureError(() => stopDistanceTable(graph, [0, 4], 'multi-target'))).toMatchObject({
      code: 'INVALID_VERTEX',
    })
  })
})

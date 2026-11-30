import { describe, expect, it } from 'bun:test'
import { ROAD_NETWORK_PRESETS, baselineDijkstra, baselineGraph, buildRoadGraph } from 'src'
import { STOP_SEARCH_MODES, shortestStopTour, stopDistanceTable } from '../../src/stop-routing'
import { NEW_YORK_STOPS, ROME_STOPS } from '../support/routing-stops'
import { fixtureNamed } from '../support/fixtures'

describe('multi-goal routing on real roads', () => {
  it.each([
    { file: 'rome99.gr', stops: ROME_STOPS, tourDistance: 8276 },
    { file: 'USA-road-d.NY.gr.gz', stops: NEW_YORK_STOPS, tourDistance: 397801 },
  ])('preserves every ordered distance on $file', ({ file, stops, tourDistance }) => {
    const network = fixtureNamed(file).load()
    const graph = buildRoadGraph(network, ROAD_NETWORK_PRESETS['compressed-sparse-row'])
    const baseline = baselineGraph(network)
    const expected = stops.flatMap((source) => {
      const { distance } = baselineDijkstra(baseline, { sources: [source] })

      return stops.map((target) => distance[target])
    })

    for (const mode of STOP_SEARCH_MODES) {
      const table = stopDistanceTable(graph, stops, mode)

      expect([...table.distances]).toEqual(expected)
      expect(shortestStopTour(table)?.distance).toBe(tourDistance)
    }
  })
})

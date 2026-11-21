import { readFileSync } from 'node:fs'
import { dijkstra, path } from 'knotkit/graph'
import type { Demo } from '../../scripts/demos/types'
import { ROAD_NETWORK_PRESETS, buildRoadGraph, parseRoadNetwork } from './src'

export const demo: Demo = {
  title: 'Road network shortest paths',
  context: 'Shortest-path search finds the least total distance along connected roads between two points.',
  build: () => {
    const source = 1425
    const target = 789
    const network = parseRoadNetwork(readFileSync(new URL('./fixtures/rome99.gr', import.meta.url), 'utf8'))
    const layouts = [ROAD_NETWORK_PRESETS['compressed-sparse-row'], ROAD_NETWORK_PRESETS['adjacency-list']]
    const searches = layouts.map((layout) => dijkstra(buildRoadGraph(network, layout), { sources: [source], target }))
    const route = path(searches[0], target)
    if (route === undefined) {
      throw new Error('The pinned Rome query must have a route.')
    }

    return {
      summary: [
        `Rome vertex ${source} to ${target}: ${route.length - 1} roads.`,
        `Packed rows and adjacency lists return ${searches.map((search) => search.distance[target]).join(' and ')} m.`,
        'The matrix is excluded because this network has parallel edges.',
      ],
      figures: [
        {
          id: 'rome-shortest-path',
          plots: [
            {
              title: 'Rome route 1425 to 789',
              xLabel: 'Roads traversed',
              yLabel: 'Distance from source (m)',
              series: [
                {
                  label: 'Shortest path, packed rows',
                  x: Array.from(route, (_, index) => index),
                  y: Array.from(route, (vertex) => searches[0].distance[vertex]),
                },
              ],
            },
          ],
        },
      ],
    }
  },
}

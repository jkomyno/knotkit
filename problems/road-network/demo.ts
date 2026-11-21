import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { type Graph, dijkstra, path } from 'knotkit/graph'
import type { Demo, DemoResult } from '../../scripts/demos/types'
import { NEW_YORK_STOPS, ROME_STOPS } from './__tests__/support/routing-stops'
import { type RoadNetwork, ROAD_NETWORK_PRESETS, buildRoadGraph, parseRoadNetwork } from './src'
import { STOP_SEARCH_MODES, shortestStopTour, stopDistanceTable } from './src/stop-routing'

function rome() {
  return parseRoadNetwork(readFileSync(new URL('./fixtures/rome99.gr', import.meta.url), 'utf8'))
}

function singleGoal(network: RoadNetwork, packed: Graph): DemoResult {
  const source = 1425
  const target = 789
  const list = buildRoadGraph(network, ROAD_NETWORK_PRESETS['adjacency-list'])
  const searches = [packed, list].map((graph) => dijkstra(graph, { sources: [source], target }))
  const route = path(searches[0], target)
  if (route === undefined) {
    throw new Error('The pinned Rome query must have a route.')
  }

  return {
    summary: [
      `Rome vertex ${source} to ${target} takes ${route.length - 1} roads.`,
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
}

function multiGoal(graph: Graph, stops: readonly number[], city: string, unit: string): DemoResult {
  const settled: number[] = []
  const tables = STOP_SEARCH_MODES.map((mode) => {
    let total = 0
    const table = stopDistanceTable(graph, stops, mode, ({ distance }) => {
      for (const cost of distance) {
        if (Number.isFinite(cost)) {
          total += 1
        }
      }
    })
    settled.push(total)
    return table
  })
  const [pairwise, full, bounded] = tables
  if (
    pairwise.distances.some(
      (distance, index) => distance !== full.distances[index] || distance !== bounded.distances[index],
    )
  ) {
    throw new Error('The three searches must agree on every ordered leg.')
  }
  const tour = shortestStopTour(bounded)
  if (tour === undefined) {
    throw new Error('The pinned stops must have a round trip.')
  }

  const cumulative = [0]
  const stopMarkers = [0]
  for (let index = 1; index < tour.route.length; index += 1) {
    const source = tour.route[index - 1]
    const target = tour.route[index]
    const result = dijkstra(graph, { sources: [source], target })
    const leg = path(result, target)
    if (leg === undefined) {
      throw new Error('Every leg of the tour must have a path.')
    }

    const start = cumulative[cumulative.length - 1]
    for (const vertex of leg.subarray(1)) {
      cumulative.push(start + result.distance[vertex])
    }
    stopMarkers.push(cumulative.length - 1)
  }

  return {
    summary: [
      `${city} round trip ${tour.route.join(' → ')} covers ${cumulative.length - 1} roads and ${tour.distance} ${unit}.`,
      `All three strategies agree on every ordered leg. The multi-target search settles ${settled[2]} vertex visits, versus ${settled[0]} pairwise and ${settled[1]} full-source.`,
    ],
    figures: [
      {
        id: `${city.toLowerCase().replaceAll(' ', '-')}-multi-goal-routing`,
        plots: [
          {
            title: `Search work for six stops in ${city}`,
            xLabel: 'Search strategy',
            yLabel: 'Settled vertex visits (thousands)',
            xTicks: ['Pairwise', 'Full-source', 'Multi-target'].map((label, value) => ({ label, value })),
            legend: false,
            series: [
              { label: 'Settled vertex visits', kind: 'bar', x: [0, 1, 2], y: settled.map((count) => count / 1000) },
            ],
          },
          {
            title: 'Shortest six-stop round trip',
            xLabel: 'Roads traversed',
            yLabel: `Cumulative distance (${unit})`,
            series: [
              { label: 'Road path', x: cumulative.map((_, index) => index), y: cumulative },
              {
                label: 'Scheduled stop',
                kind: 'scatter',
                x: stopMarkers,
                y: stopMarkers.map((index) => cumulative[index]),
              },
            ],
          },
        ],
      },
    ],
  }
}

const packedRows = ROAD_NETWORK_PRESETS['compressed-sparse-row']

export const demo: Demo = {
  title: 'Road network shortest paths',
  context: 'Compare ways to find the cheapest paths between stops on a directed road network.',
  build: () => {
    const network = rome()
    const graph = buildRoadGraph(network, packedRows)
    const tour = multiGoal(graph, ROME_STOPS, 'Rome', 'm')
    return { summary: tour.summary, figures: [...tour.figures, ...singleGoal(network, graph).figures] }
  },
  choices: [
    {
      label: 'Visit six stops in New York',
      build: () => {
        const bytes = readFileSync(new URL('./fixtures/USA-road-d.NY.gr.gz', import.meta.url))
        const network = parseRoadNetwork(gunzipSync(bytes).toString('utf8'))
        return multiGoal(buildRoadGraph(network, packedRows), NEW_YORK_STOPS, 'New York', 'file units')
      },
    },
    {
      label: 'Compare layouts on a single route',
      build: () => {
        const network = rome()
        return singleGoal(network, buildRoadGraph(network, packedRows))
      },
    },
  ],
}

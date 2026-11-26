import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { type Graph, dijkstra, path } from 'knotkit/graph'
import type { Demo, DemoResult } from '../../scripts/demos/types'
import { NEW_YORK_STOPS, ROME_STOPS } from './__tests__/support/routing-stops'
import { type RoadNetwork, ROAD_NETWORK_PRESETS, buildRoadGraph, parseRoadNetwork } from './src'
import { STOP_SEARCH_MODES, shortestStopTour, stopDistanceTable } from './src/stop-routing'

const grouped = new Intl.NumberFormat('en-US')

function zeroBasedTicks(max: number): number[] {
  const magnitude = 10 ** (Math.floor(Math.log10(max)) - 1)
  const step =
    [1, 2, 5, 10].map((multiple) => multiple * magnitude).find((candidate) => max / candidate <= 5) ?? 10 * magnitude

  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step)
}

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

  const reached = Array.from(route, (vertex) => searches[0].distance[vertex] / 1000)
  const roads = reached.slice(1).map((distance, index) => distance - reached[index])
  const total = reached[reached.length - 1]
  const descending = roads.toSorted((left, right) => right - left)

  let half = 0

  for (let covered = 0; covered < total / 2; half += 1) {
    covered += descending[half]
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
            title: `${total.toFixed(1)} km in ${roads.length} roads; the ${half} longest, in blue, cover half of it`,
            xLabel: `Road along the shortest path from vertex ${source} to ${target}`,
            yLabel: 'Road length (km)',
            yTicks: [...Array.from({ length: Math.ceil(descending[0] - 0.4) }, (_, value) => value), descending[0]].map(
              (value) => ({ value, label: Number.isInteger(value) ? String(value) : value.toFixed(2) }),
            ),
            legend: false,
            series: [
              {
                label: 'Other roads',
                kind: 'bar',
                colorIndex: 5,
                x: roads.flatMap((length, index) => (length < descending[half - 1] ? [index + 1] : [])),
                y: roads.filter((length) => length < descending[half - 1]),
              },
              {
                label: 'Longest roads',
                kind: 'bar',
                colorIndex: 0,
                x: roads.flatMap((length, index) => (length >= descending[half - 1] ? [index + 1] : [])),
                y: roads.filter((length) => length >= descending[half - 1]),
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
  const searches: number[] = []
  const tables = STOP_SEARCH_MODES.map((mode) => {
    let total = 0
    let count = 0
    const table = stopDistanceTable(graph, stops, mode, ({ distance }) => {
      count += 1

      for (const cost of distance) {
        if (Number.isFinite(cost)) {
          total += 1
        }
      }
    })

    settled.push(total)
    searches.push(count)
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

  const methods = ['Point-to-point, per pair', 'Full search, per stop', 'Multi-target, per stop']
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
        title: `${stops.length} stops in ${city}: multi-target search settles ${(settled[1] / settled[2]).toFixed(1)}× fewer vertices than full search`,
        highlight: methods[2],
        metrics: [
          {
            title: 'Settled vertex visits',
            unit: 'Vertices settled while filling the distance table',
            ticks: zeroBasedTicks(Math.max(...settled)),
          },
          {
            title: 'Searches',
            unit: `Dijkstra runs: ${searches[2]} per stop, not ${searches[0]} per pair`,
            ticks: zeroBasedTicks(Math.max(...searches)),
          },
        ],
        rows: methods.map((method, index) => ({
          method,
          values: [
            { value: settled[index], label: grouped.format(settled[index]) },
            { value: searches[index], label: String(searches[index]) },
          ],
        })),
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

import { describe, expect, it } from 'bun:test'
import { dijkstra, type DijkstraResult, path } from 'knotkit/graph'
import {
  baselineDijkstra,
  type BaselineDijkstraResult,
  baselineGraph,
  buildRoadGraph,
  layoutsFor,
  type RoadNetwork,
} from 'src'
import { expectSameColumn } from '../support/columns'
import { fixtureNamed } from '../support/fixtures'
import { distanceViolations } from '../support/optimality'
import { SEEDED_QUERY_SEED, seededQueries } from '../support/seeded-queries'
import { bellmanFord } from '../unit/helpers/bellman-ford'

const romeFixture = fixtureNamed('rome99.gr')
const newYorkFixture = fixtureNamed('USA-road-d.NY.gr.gz')
const rome = romeFixture.load()
const newYork = newYorkFixture.load()

function graphsOf(network: RoadNetwork, hasParallelEdges: boolean) {
  return layoutsFor({ vertexCount: network.vertexCount, hasParallelEdges }).map(
    (layout) => [layout.kind, buildRoadGraph(network, layout)] as const,
  )
}

const romeGraphs = graphsOf(rome, romeFixture.hasParallelEdges)
const newYorkGraphs = graphsOf(newYork, newYorkFixture.hasParallelEdges)
const romeBaseline = baselineGraph(rome)
const newYorkBaseline = baselineGraph(newYork)

const ROME_QUERY_SEED = 0x5eed_0001
const ROME_QUERY_COUNT = 3

const NEW_YORK_SWEEP_SOURCE = 1

const NEW_YORK_QUERY_COUNT = 6

const PINNED_NEW_YORK_DISTANCES: readonly (readonly [source: number, target: number, distance: number])[] = [
  [62_454, 102_586, 592_782],
  [234_927, 184_081, 765_033],
  [187_166, 32_923, 294_033],
  [55_362, 69_284, 287_344],
  [203_500, 93_387, 557_017],
  [30_517, 82_461, 968_742],
]

const PINNED_NEW_YORK_SWEEP = { reachedCount: 264_346, totalDistance: 186_686_642_878 } as const

const ROME_SOURCES = seededQueries(ROME_QUERY_SEED, ROME_QUERY_COUNT, rome.vertexCount - 1).map(([source]) => source)
const newYorkPackedRows = newYorkGraphs[0][1]

function expectSameSettledDistances(
  packageResult: DijkstraResult,
  unbounded: BaselineDijkstraResult,
  bounded: BaselineDijkstraResult,
  target: number,
  label: string,
): void {
  const final = packageResult.distance[target]

  if (bounded.distance[target] !== final) {
    throw new Error(
      `${label}: the target is ${String(final)} for the package and ${String(bounded.distance[target])} for the baseline`,
    )
  }

  for (let vertex = 0; vertex < packageResult.distance.length; vertex += 1) {
    if (unbounded.distance[vertex] >= final) {
      continue
    }

    const reported = packageResult.distance[vertex]

    if (reported !== unbounded.distance[vertex]) {
      throw new Error(
        `${label}: vertex ${vertex} is ${String(reported)} for the package and ${String(unbounded.distance[vertex])} for the baseline`,
      )
    }
  }
}

describe('Rome against three independent oracles', () => {
  it.each(ROME_SOURCES)('agrees with Bellman-Ford and the baseline from %i', (source) => {
    const expected = Array.from(bellmanFord(rome, [source]))
    const baseline = Array.from(baselineDijkstra(romeBaseline, { sources: [source] }).distance)

    expect(baseline).toEqual(expected)

    for (const [kind, graph] of romeGraphs) {
      const { distance, parent } = dijkstra(graph, { sources: [source] })

      expect(Array.from(distance), `layout ${kind}`).toEqual(expected)
      expect(distanceViolations(rome, [source], distance, parent), `layout ${kind}`).toEqual([])
    }
  })

  it('answers byte for byte the same on both layouts, parents included', () => {
    const [firstKind, first] = romeGraphs[0]
    const sources = [ROME_SOURCES[0]]
    const packed = dijkstra(first, { sources })

    for (const [kind, graph] of romeGraphs.slice(1)) {
      const result = dijkstra(graph, { sources })

      expect(result.distance, `${firstKind} against ${kind}`).toEqual(packed.distance)
      expect(result.parent, `${firstKind} against ${kind}`).toEqual(packed.parent)
    }
  })
})

describe('New York at scale', () => {
  it('reaches the whole network from one source at the recorded distances', () => {
    const sources = [NEW_YORK_SWEEP_SOURCE]
    const { distance, parent } = dijkstra(newYorkPackedRows, { sources })
    const baseline = baselineDijkstra(newYorkBaseline, { sources })

    let reachedCount = 0
    let totalDistance = 0

    for (const value of distance) {
      if (value === Infinity) {
        continue
      }

      reachedCount += 1
      totalDistance += value
    }

    expect(reachedCount).toBe(PINNED_NEW_YORK_SWEEP.reachedCount)
    expect(totalDistance).toBe(PINNED_NEW_YORK_SWEEP.totalDistance)
    expect(Array.from(distance)).toEqual(Array.from(baseline.distance))
    expect(distanceViolations(newYork, sources, distance, parent)).toEqual([])
  })

  it('draws the pinned queries from the seed the table records', () => {
    const drawn = seededQueries(SEEDED_QUERY_SEED, NEW_YORK_QUERY_COUNT, newYork.vertexCount - 1)

    expect(drawn).toEqual(PINNED_NEW_YORK_DISTANCES.map(([source, target]) => [source, target]))
  })

  it.each(PINNED_NEW_YORK_DISTANCES)(
    'answers %i to %i at the recorded %i file units, the same on every layout',
    (source, target, distance) => {
      const label = `${source} to ${target}`
      const results = newYorkGraphs.map(
        ([kind, graph]) => [kind, dijkstra(graph, { sources: [source], target })] as const,
      )
      const [firstKind, packedRows] = results[0]
      const sources = [source]
      const unbounded = baselineDijkstra(newYorkBaseline, { sources })
      const bounded = baselineDijkstra(newYorkBaseline, { sources, target })

      if (packedRows.distance[target] !== distance) {
        throw new Error(`${label}: recorded ${distance}, found ${String(packedRows.distance[target])}`)
      }

      expectSameSettledDistances(packedRows, unbounded, bounded, target, label)

      const firstRoute = path(packedRows, target)

      expect(firstRoute?.[0]).toBe(source)
      expect(firstRoute?.at(-1)).toBe(target)

      for (const [kind, result] of results.slice(1)) {
        expectSameColumn(result.distance, packedRows.distance, `${label}, distance, ${firstKind} against ${kind}`)
        expectSameColumn(result.parent, packedRows.parent, `${label}, parent, ${firstKind} against ${kind}`)
        expect(path(result, target)).toEqual(firstRoute)
      }
    },
  )
})

import { dijkstra, path } from '@knotkit/graph'
import { benchmarkSink } from '@knotkit/testing'
import { baselineDijkstra, baselineGraph, buildRoadGraph, layoutsFor } from 'src'
import { fixtureNamed } from '../support/fixtures'
import { SEEDED_QUERY_SEED, seededQueries } from '../support/seeded-queries'

const sink = benchmarkSink()

const HEAVY_NETWORK_VERTEX_COUNT = 100_000
const HEAVY_NETWORK_OPTIONS = { iterations: 5, time: 0, warmupIterations: 1, warmupTime: 0 } as const
const LIGHT_NETWORK_OPTIONS = { iterations: 50, time: 0, warmupIterations: 5, warmupTime: 0 } as const

function optionsFor(vertexCount: number) {
  return vertexCount > HEAVY_NETWORK_VERTEX_COUNT ? HEAVY_NETWORK_OPTIONS : LIGHT_NETWORK_OPTIONS
}

function expectAgreement(answers: readonly number[], label: string): void {
  const [first] = answers

  for (const answer of answers) {
    if (answer !== first) {
      throw new Error(`${label}: one row answers ${String(answer)} and another ${String(first)}`)
    }
  }
}

for (const fileName of ['rome99.gr', 'USA-road-d.NY.gr.gz']) {
  const fixture = fixtureNamed(fileName)
  const network = fixture.load()
  const layouts = layoutsFor({ vertexCount: network.vertexCount, hasParallelEdges: fixture.hasParallelEdges })
  const graphs = layouts.map((layout) => [layout.kind, buildRoadGraph(network, layout)] as const)
  const baselineRows = baselineGraph(network)
  const [querySource, queryTarget] = seededQueries(SEEDED_QUERY_SEED, 1, network.vertexCount - 1)[0]
  const label = `n = ${network.vertexCount}, m = ${network.sources.length}`
  const options = optionsFor(network.vertexCount)
  const probe = network.vertexCount - 1

  describe(`buildRoadGraph (${label})`, () => {
    test('every layout against hand-written rows', async ({ bench }) => {
      expectAgreement(
        [...graphs.map(([, graph]) => graph.edgeCount), baselineRows.offsets[network.vertexCount]],
        `build edge count, ${label}`,
      )

      const cases = layouts.map((layout) =>
        bench(`build / ${layout.kind}`, () => {
          sink[0] = buildRoadGraph(network, layout).edgeCount
        }),
      )
      const baseline = bench('build / hand-written rows', () => {
        sink[0] = baselineGraph(network).offsets[network.vertexCount]
      })

      await bench.compare(...cases, baseline, options)
    })
  })

  describe(`dijkstra from one source (${label}, vertex = ${querySource})`, () => {
    test('every layout against hand-written rows', async ({ bench }) => {
      const sources = [querySource]

      expectAgreement(
        [
          ...graphs.map(([, graph]) => dijkstra(graph, { sources }).distance[probe]),
          baselineDijkstra(baselineRows, { sources }).distance[probe],
        ],
        `one-source distance at ${probe}, ${label}`,
      )

      const cases = graphs.map(([kind, graph]) =>
        bench(`dijkstra / ${kind}`, () => {
          sink[0] = dijkstra(graph, { sources }).distance[probe]
        }),
      )
      const baseline = bench('dijkstra / hand-written rows', () => {
        sink[0] = baselineDijkstra(baselineRows, { sources }).distance[probe]
      })

      await bench.compare(...cases, baseline, options)
    })
  })

  describe(`dijkstra to one target (${label}, ${querySource} to ${queryTarget})`, () => {
    test('every layout against hand-written rows', async ({ bench }) => {
      const query = { sources: [querySource], target: queryTarget }
      const answers = [
        ...graphs.map(([kind, graph]) => [kind, dijkstra(graph, query)] as const),
        ['hand-written rows', baselineDijkstra(baselineRows, query)] as const,
      ]

      expectAgreement(
        answers.map(([, answer]) => answer.distance[queryTarget]),
        `target cost from ${querySource} to ${queryTarget}, ${label}`,
      )

      for (const [kind, answer] of answers) {
        const route = path(answer, queryTarget)

        if (route?.[0] !== querySource || route.at(-1) !== queryTarget) {
          throw new Error(`${kind}: the route to ${queryTarget} does not run from ${querySource}, ${label}`)
        }
      }

      const cases = graphs.map(([kind, graph]) =>
        bench(`dijkstra and path / ${kind}`, () => {
          sink[0] = path(dijkstra(graph, query), queryTarget)?.length ?? 0
        }),
      )
      const baseline = bench('dijkstra and path / hand-written rows', () => {
        sink[0] = path(baselineDijkstra(baselineRows, query), queryTarget)?.length ?? 0
      })

      await bench.compare(...cases, baseline, options)
    })
  })
}

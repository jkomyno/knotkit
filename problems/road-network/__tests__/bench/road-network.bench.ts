import { BUILD_INVOCATIONS_PER_SAMPLE, buildBatch } from '../../../../scripts/benchmarks/overhead-build.mjs'
import { dijkstra, path } from 'knotkit/graph'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { baselineDijkstra, baselineGraph, buildRoadGraph, ROAD_NETWORK_PRESETS } from 'src'
import { frontierDijkstra } from 'src/frontier-dijkstra'
import { ROAD_FRONTIER_PRESETS } from 'src/injectables'
import { fixtureNamed } from '../support/fixtures'
import { SEEDED_QUERY_SEED, seededQueries } from '../support/seeded-queries'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const emit = (value: number): void => {
  sink[0] = value
}

const HEAVY_NETWORK_VERTEX_COUNT = 100_000
const HEAVY_NETWORK_OPTIONS = { iterations: 5, time: 0, warmupIterations: 1, warmupTime: 0 } as const
const LIGHT_NETWORK_OPTIONS = { iterations: 50, time: 0, warmupIterations: 5, warmupTime: 0 } as const

for (const fileName of ['rome99.gr', 'USA-road-d.NY.gr.gz']) {
  const network = fixtureNamed(fileName).load()
  const { vertexCount: vertices, sources } = network
  const edges = sources.length
  const layouts = [ROAD_NETWORK_PRESETS['compressed-sparse-row'], ROAD_NETWORK_PRESETS['adjacency-list']]
  const graphs = layouts.map((layout) => [layout.kind, buildRoadGraph(network, layout)] as const)
  const baselineRows = baselineGraph(network)
  const [source, target] = seededQueries(SEEDED_QUERY_SEED, 1, vertices - 1)[0]
  const options = vertices > HEAVY_NETWORK_VERTEX_COUNT ? HEAVY_NETWORK_OPTIONS : LIGHT_NETWORK_OPTIONS
  const label = `fixture = ${fileName}, vertices = ${vertices}, edges = ${edges}`
  const metadata = { fixture: fileName, vertices, edges, options, order: 'baseline-first' }

  benchmark(`interface overhead / graph build (${label})`, async ({ bench, meta }) => {
    let expected = 0

    for (let vertex = 0; vertex < vertices; vertex++) {
      for (let slot = baselineRows.offsets[vertex]; slot < baselineRows.offsets[vertex + 1]; slot++) {
        expected += Math.imul(vertex + 1, baselineRows.targets[slot] + 31) ^ baselineRows.weights[slot]
      }
    }

    for (const [kind, graph] of graphs) {
      assert.strictEqual(graph.edgeCount, edges, kind)
      let checksum = 0

      for (let vertex = 0; vertex < vertices; vertex++) {
        graph.forEachNeighbor(vertex, (neighbor, weight) => {
          checksum += Math.imul(vertex + 1, neighbor + 31) ^ weight
        })
      }

      assert.strictEqual(checksum, expected, kind)
    }

    assert.strictEqual(baselineRows.offsets[vertices], edges)
    Object.assign(meta, {
      interfaceOverhead: {
        ...metadata,
        phase: 'build',
        invocationsPerSample: BUILD_INVOCATIONS_PER_SAMPLE,
        workload: 'graph',
      },
    })

    const baseline = bench(
      'baseline',
      buildBatch(() => baselineGraph(network).offsets[vertices], emit),
    )
    const rows = layouts.map((layout) =>
      bench(
        layout.kind,
        buildBatch(() => buildRoadGraph(network, layout).edgeCount, emit),
      ),
    )

    await bench.compare(baseline, ...rows, options)
  })

  for (const workload of ['one-source', 'to-target'] as const) {
    const query = { sources: [source], target: workload === 'to-target' ? target : undefined }
    const consume = (answer: ReturnType<typeof dijkstra>): void => {
      emit(query.target === undefined ? answer.distance[vertices - 1] : answer.distance[query.target])
    }

    benchmark(`interface overhead / dijkstra ${workload} (${label})`, async ({ bench, meta }) => {
      const expected = baselineDijkstra(baselineRows, query)

      for (const [kind, graph] of graphs) {
        const actual = dijkstra(graph, query)

        if (query.target === undefined) {
          assert.deepEqual(actual.distance, expected.distance, kind)
        } else {
          assert.strictEqual(actual.distance[query.target], expected.distance[query.target], kind)

          for (const answer of [actual, expected]) {
            const route = path(answer, query.target)

            assert.strictEqual(route?.[0], source, kind)
            assert.strictEqual(route?.at(-1), query.target, kind)
          }
        }
      }

      Object.assign(meta, {
        interfaceOverhead: {
          ...metadata,
          phase: 'query',
          invocationsPerSample: 1,
          workload,
          queries: 1,
          seed: SEEDED_QUERY_SEED,
          source,
          target: query.target,
        },
      })

      const baseline = bench('baseline', () => consume(baselineDijkstra(baselineRows, query)))
      const rows = graphs.map(([kind, graph]) => bench(kind, () => consume(dijkstra(graph, query))))

      await bench.compare(baseline, ...rows, options)
    })
    benchmark(`interface overhead / frontier control ${workload} (${label})`, async ({ bench, meta }) => {
      const rows = [
        ['baseline', () => baselineDijkstra(baselineRows, query)],
        ['generic-checked', () => frontierDijkstra(baselineRows, query, ROAD_FRONTIER_PRESETS.generic, true)],
        ['dense-checked', () => frontierDijkstra(baselineRows, query, ROAD_FRONTIER_PRESETS['dense-integer'], true)],
        ['dense-trusted', () => frontierDijkstra(baselineRows, query, ROAD_FRONTIER_PRESETS['dense-integer'], false)],
      ] as const
      const expected = rows[0][1]()

      // The trusted arm uses only the vended, parsed networks with nonnegative weights.
      assert.ok(baselineRows.weights.every((weight) => weight >= 0 && Number.isFinite(weight)))

      for (const [name, run] of rows.slice(1)) {
        const result = run()

        if (query.target === undefined) {
          assert.deepEqual(result.distance, expected.distance, name)
        } else {
          assert.strictEqual(result.distance[query.target], expected.distance[query.target], name)
        }
      }

      Object.assign(meta, {
        interfaceOverhead: {
          ...metadata,
          phase: 'frontier',
          workload,
          invocationsPerSample: 1,
          source,
          target: query.target,
        },
      })
      await bench.compare(...rows.map(([name, run]) => bench(name, () => consume(run()))), options)
    })
  }
}

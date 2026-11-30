import { describe, test } from 'bun:test'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { ROAD_NETWORK_PRESETS, buildRoadGraph } from 'src'
import { STOP_SEARCH_MODES, stopDistanceTable } from '../../src/stop-routing'
import { NEW_YORK_STOPS, ROME_STOPS } from '../support/routing-stops'
import { fixtureNamed } from '../support/fixtures'

const benchmark = benchmarkTest(test)
const sink = benchmarkSink()

describe('six-stop distance table', () => {
  for (const { file, stops, iterations } of [
    { file: 'rome99.gr', stops: ROME_STOPS, iterations: 50 },
    { file: 'USA-road-d.NY.gr.gz', stops: NEW_YORK_STOPS, iterations: 10 },
  ]) {
    benchmark(`search strategies on ${file}`, async ({ bench }) => {
      const network = fixtureNamed(file).load()
      const graph = buildRoadGraph(network, ROAD_NETWORK_PRESETS['compressed-sparse-row'])
      const cases = STOP_SEARCH_MODES.map((mode) =>
        bench(mode, () => {
          sink[0] = stopDistanceTable(graph, stops, mode).distances[1]
        }),
      )

      await bench.compare(...cases, { iterations, time: 0, warmupIterations: 5, warmupTime: 0 })
    })
  }
})

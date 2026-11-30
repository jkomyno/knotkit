import { benchmarkSink, layoutRows, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { MINIMIZER_INDEX_KINDS, __MINIMIZER_INDEX_LAYOUTS, clusterReads } from 'src'
import { loadFixtures } from '../support/fixtures'
import { recordIndexCalls, replayIndexCalls } from '../support/index-trace'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const { reads } = loadFixtures()[0].load()
const { calls } = (() => {
  const traced = recordIndexCalls(__MINIMIZER_INDEX_LAYOUTS['map-of-arrays'])

  clusterReads(reads, traced.createIndex)
  return traced
})()
const iterations = { iterations: 30, time: 0, warmupIterations: 5, warmupTime: 0 }
const layouts = layoutRows(MINIMIZER_INDEX_KINDS, __MINIMIZER_INDEX_LAYOUTS)

benchmark('clusterReads (corpus = simulated-transcriptome, options = nanopore)', async ({ bench }) => {
  const rows = layouts.map(([kind, create]) =>
    bench(kind, () => {
      sink[0] = clusterReads(reads, create).representatives.length
    }),
  )

  await bench.compare(...rows, iterations)
})

benchmark('minimizer index replay (corpus = simulated-transcriptome, options = nanopore)', async ({ bench }) => {
  const rows = layouts.map(([kind, create]) =>
    bench(kind, () => {
      sink[0] = replayIndexCalls(create, calls)
    }),
  )

  await bench.compare(...rows, iterations)
})

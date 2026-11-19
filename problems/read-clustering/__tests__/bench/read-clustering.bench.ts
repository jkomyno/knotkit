import { benchmarkSink, layoutRows } from '@knotkit/testing'
import { test } from 'vitest'
import { MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS, READ_CLUSTERING_PRESETS, clusterReads } from 'src'
import { loadFixtures } from '../support/fixtures'
import { recordIndexCalls, replayIndexCalls } from '../support/index-trace'

const sink = benchmarkSink()
const { reads } = loadFixtures()[0].load()
const { calls } = (() => {
  const traced = recordIndexCalls(READ_CLUSTERING_PRESETS['map-of-arrays'])
  clusterReads(reads, traced.layout)
  return traced
})()
const iterations = { iterations: 30, time: 0, warmupIterations: 5, warmupTime: 0 }

test('clusterReads (corpus = simulated-transcriptome, preset = nanopore)', async ({ bench }) => {
  const rows = layoutRows(MINIMIZER_INDEX_KINDS, READ_CLUSTERING_PRESETS).map(([kind, layout]) =>
    bench(kind, () => {
      sink[0] = clusterReads(reads, layout).representatives.length
    }),
  )
  await bench.compare(...rows, iterations)
})

test('minimizer index replay (corpus = simulated-transcriptome, preset = nanopore)', async ({ bench }) => {
  const rows = layoutRows(MINIMIZER_INDEX_KINDS, MINIMIZER_INDEX_LAYOUTS).map(([kind, create]) =>
    bench(kind, () => {
      sink[0] = replayIndexCalls(create, calls)
    }),
  )
  await bench.compare(...rows, iterations)
})

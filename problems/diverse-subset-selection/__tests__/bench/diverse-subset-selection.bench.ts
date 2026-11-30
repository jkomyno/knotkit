import { splitmix32 } from 'knotkit/prng'
import { sampleIndices } from 'knotkit/sampling'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { greedyDeterminantSubset } from 'src'
import { loadFixtures } from '../support/fixtures'
import { topQualitySubset, UNIFORM_SEED } from '../support/search-study'

const benchmark = benchmarkTest(test)

const { candidates, subsetSize } = loadFixtures()[0].load()
const sink = benchmarkSink()
const random = splitmix32(UNIFORM_SEED)

benchmark('seeded search results (candidates = 384, subset size = 8)', async ({ bench }) => {
  await bench.compare(
    bench('top quality', () => {
      sink[0] = topQualitySubset(candidates, subsetSize)[0]
    }),
    bench('uniform', () => {
      sink[0] = sampleIndices(random, candidates.length, subsetSize)[0]
    }),
    bench('greedy determinant', () => {
      sink[0] = greedyDeterminantSubset(candidates, subsetSize).indices[0]
    }),
    { time: 250, warmupTime: 100 },
  )
})

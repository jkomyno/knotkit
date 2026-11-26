import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { loadFixtures } from '../support/fixtures'
import { buildWorkloads } from '../support/workloads'

const { vectors, queries } = loadFixtures()[0].load()
const workloads = buildWorkloads(vectors)
const sink = benchmarkSink()

test('search (dimensions = 8, vectors = 2048, queries = 64, k = 10)', async ({ bench }) => {
  const rows = workloads.map(({ kind, probes, search }) =>
    bench(`${kind} (probes = ${probes ?? 'all'})`, () => {
      let checksum = 0

      for (const query of queries) {
        const result = search(query)

        checksum += result.neighbors[0].id
      }

      sink[0] = checksum
    }),
  )

  await bench.compare(...rows, { iterations: 40, time: 0, warmupIterations: 5, warmupTime: 0 })
})

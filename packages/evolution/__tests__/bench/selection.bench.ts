import { benchmarkTest } from 'knotkit/testing'
import { splitmix32 } from 'knotkit/prng'
import { describe, test } from 'bun:test'
import { exponentialRankLogWeights, exponentialRankWeights, rankSelection, tournamentSelection } from '../../src'
import { BENCH_OPTIONS, sink, LARGE_BENCH_OPTIONS, scores, SEED } from './bench-support'

const benchmark = benchmarkTest(test)

const POPULATIONS = [
  { size: 256, options: BENCH_OPTIONS },
  { size: 2_048, options: LARGE_BENCH_OPTIONS },
] as const

for (const { size, options } of POPULATIONS) {
  const label = size.toLocaleString()
  const population = scores(size)

  describe(`selection of ${label} indices from ${label} scores`, () => {
    const random = splitmix32(SEED)

    benchmark('tournament and rank policies', async ({ bench }) => {
      const tournaments = [2, 8].map((tournamentSize) =>
        bench(`tournamentSelection (t = ${tournamentSize})`, () => {
          sink[0] = tournamentSelection(random, population, size, tournamentSize, 'minimize').length
        }),
      )

      await bench.compare(
        ...tournaments,
        bench('rankSelection', () => {
          sink[0] = rankSelection(random, population, size, 'minimize').length
        }),
        options,
      )
    })
  })

  describe(`rank weights over ${label} scores`, () => {
    benchmark('linear-space and log-space weights', async ({ bench }) => {
      await bench.compare(
        bench('exponentialRankWeights', () => {
          sink[0] = exponentialRankWeights(population, 'minimize').length
        }),
        bench('exponentialRankLogWeights', () => {
          sink[0] = exponentialRankLogWeights(population, 'minimize').length
        }),
        options,
      )
    })
  })
}

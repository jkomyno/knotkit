import { splitmix32 } from '@knotkit/prng'
import { bench, describe } from 'vitest'
import { exponentialRankLogWeights, exponentialRankWeights, rankSelection, tournamentSelection } from 'src'
import { BENCH_OPTIONS, benchmarkSink, LARGE_BENCH_OPTIONS, scores, SEED } from './bench-support'

const POPULATIONS = [
  { size: 256, options: BENCH_OPTIONS },
  { size: 2_048, options: LARGE_BENCH_OPTIONS },
] as const

for (const { size, options } of POPULATIONS) {
  const label = size.toLocaleString()
  const population = scores(size)

  describe(`selection of ${label} indices from ${label} scores`, () => {
    const random = splitmix32(SEED)

    for (const tournamentSize of [2, 8]) {
      bench(
        `tournamentSelection (t = ${tournamentSize})`,
        () => {
          benchmarkSink[0] = tournamentSelection(random, population, size, tournamentSize, 'minimize').length
        },
        options,
      )
    }

    bench(
      'rankSelection',
      () => {
        benchmarkSink[0] = rankSelection(random, population, size, 'minimize').length
      },
      options,
    )
  })

  describe(`rank weights over ${label} scores`, () => {
    bench(
      'exponentialRankWeights',
      () => {
        benchmarkSink[0] = exponentialRankWeights(population, 'minimize').length
      },
      options,
    )

    bench(
      'exponentialRankLogWeights',
      () => {
        benchmarkSink[0] = exponentialRankLogWeights(population, 'minimize').length
      },
      options,
    )
  })
}

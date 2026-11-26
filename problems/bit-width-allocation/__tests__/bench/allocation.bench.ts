import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { ALLOCATORS, exhaustiveAllocation } from 'src'
import { loadFixtures } from '../support/fixtures'

const sink = benchmarkSink()

for (const fixture of loadFixtures()) {
  const { problem, budget } = fixture.load()

  test(`bit-width allocation (workload = ${fixture.name}, layers = ${problem.layers.length})`, async ({ bench }) => {
    const rows = Object.entries(ALLOCATORS).filter(
      ([, solve]) => solve !== exhaustiveAllocation || problem.layers.length <= 9,
    )

    await bench.compare(
      ...rows.map(([name, solve]) => {
        const { bits, loss } = solve(problem, budget)!

        return bench(`${name} (bits = ${bits}, loss = ${loss})`, () => {
          sink[0] = solve(problem, budget)!.loss
        })
      }),
      { time: 300, warmupTime: 100 },
    )
  })
}

import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { DOT_PRODUCTS, packWeights } from 'src'
import { loadFixtures } from '../support/fixtures'

const sink = benchmarkSink()

for (const fixture of loadFixtures()) {
  const { weights, input } = fixture.load()
  const row = packWeights(weights)

  test(`packed dot product (length = ${fixture.length})`, async ({ bench }) => {
    const methods = Object.entries(DOT_PRODUCTS).map(([name, dot]) =>
      bench(name, () => {
        sink[0] = dot(row, input)
      }),
    )

    await bench.compare(...methods, { time: 300, warmupTime: 100 })
  })
}

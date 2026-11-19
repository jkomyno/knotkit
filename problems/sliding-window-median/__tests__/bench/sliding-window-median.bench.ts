import { benchmarkSink } from '@knotkit/testing'
import { test } from 'vitest'
import { loadFixtures, wideWidths, widths } from '../support/fixtures'
import { maintainedScans, scans } from '../support/scans'

const sink = benchmarkSink()
for (const { name, load } of loadFixtures()) {
  const values = load()
  for (const width of widths) {
    test(`sliding-window median (input = ${name}, width = ${width})`, async ({ bench }) => {
      const algorithms = wideWidths.includes(width) ? maintainedScans : scans
      const rows = algorithms.map(([algorithm, scan]) =>
        bench(algorithm, () => {
          let checksum = 0
          scan(values, width, (median) => {
            checksum += median
          })
          sink[0] = checksum
        }),
      )
      await bench.compare(...rows, { iterations: 10, time: 0, warmupIterations: 3, warmupTime: 0 })
    })
  }
}

import { benchmarkSink } from '@knotkit/testing'
import { test } from 'vitest'
import { loadFixtures, widths } from '../support/fixtures'
import { scans } from '../support/scans'

const sink = benchmarkSink()
const compare = (a: number, b: number): number => a - b

for (const { name, load } of loadFixtures()) {
  const values = load()
  for (const width of widths) {
    test(`sliding-window minimum (input = ${name}, width = ${width})`, async ({ bench }) => {
      const rows = scans.map(([layout, scan]) => {
        let comparisons = 0
        scan(
          values,
          width,
          (a, b) => {
            comparisons++
            return a - b
          },
          () => {},
        )
        return bench(`${layout} (${(comparisons / values.length).toFixed(3)} comparisons/item)`, () => {
          let checksum = 0
          scan(values, width, compare, (value, position) => {
            checksum += value + position
          })
          sink[0] = checksum
        })
      })
      await bench.compare(...rows, { iterations: 20, time: 0, warmupIterations: 5, warmupTime: 0 })
    })
  }
}

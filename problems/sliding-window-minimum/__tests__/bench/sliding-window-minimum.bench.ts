import { benchmarkSink } from 'knotkit/testing'
import { assert, test } from 'vitest'
import type { MinimumScan } from 'src'
import { loadFixtures, widths } from '../support/fixtures'
import { scans } from '../support/scans'

const sink = benchmarkSink()
const compare = (a: number, b: number): number => a - b

for (const { name: fixture, load } of loadFixtures()) {
  const values = load()
  const forwardOnly = values.every((value, index) => index === 0 || compare(values[index - 1], value) <= 0)
  for (const width of widths) {
    test(`sliding-window minimum (input = ${fixture}, width = ${width})`, async ({ bench }) => {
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

    const [baseline, ...layouts] = scans
    const options = { iterations: 20, time: 0, warmupIterations: 5, warmupTime: 0 } as const
    for (const phase of ['build', 'query'] as const) {
      test(`interface tax / minimum ${phase} (input = ${fixture}, width = ${width})`, async ({ bench, task }) => {
        let firstWindow: number | undefined
        let checksum = 0
        const emit = (value: number, position: number): void => {
          checksum = (Math.imul(checksum, 31) + value) | 0
          checksum = (Math.imul(checksum, 31) + position) | 0
          firstWindow ??= performance.now()
        }
        function checkedScan(scan: MinimumScan) {
          checksum = 0
          firstWindow = undefined
          scan(values, width, compare, emit)
          assert.isDefined(firstWindow, 'first-window timing boundary')
          return checksum
        }

        const expected = checkedScan(baseline[1])
        for (const [kind, scan] of layouts) {
          assert.strictEqual(checkedScan(scan), expected, kind)
        }
        Object.assign(task.meta, {
          interfaceTax: {
            fixture,
            phase,
            workload: 'minimum',
            values: values.length,
            width,
            forwardOnly,
            queries: values.length - width,
            options,
            order: 'baseline-last',
          },
        })

        const rows = [...layouts, ['baseline', baseline[1]] as const].map(([kind, scan]) =>
          bench(kind, () => {
            checksum = 0
            firstWindow = undefined
            const start = performance.now()
            scan(values, width, compare, emit)
            const end = performance.now()
            sink[0] = checksum
            const boundary = firstWindow!
            return { overriddenDuration: phase === 'build' ? boundary - start : end - boundary }
          }),
        )
        await bench.compare(...rows, options)
      })
    }
  }
}

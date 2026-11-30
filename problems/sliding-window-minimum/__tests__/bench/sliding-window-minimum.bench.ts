import { BUILD_INVOCATIONS_PER_SAMPLE, buildBatch } from '../../../../scripts/benchmarks/overhead-build.mjs'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import type { MinimumScan } from 'src'
import { loadFixtures, widths } from '../support/fixtures'
import { scans } from '../support/scans'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const compare = (a: number, b: number): number => a - b

for (const { name: fixture, load } of loadFixtures()) {
  const values = load()
  const forwardOnly = values.every((value, index) => index === 0 || compare(values[index - 1], value) <= 0)

  for (const width of widths) {
    benchmark(`sliding-window minimum (input = ${fixture}, width = ${width})`, async ({ bench }) => {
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

    const [rescan, baseline, ...layouts] = scans
    const options = { iterations: 20, time: 0, warmupIterations: 5, warmupTime: 0 } as const
    const firstWindowValues = values.slice(0, width)

    for (const phase of ['build', 'query'] as const) {
      const input = phase === 'build' ? firstWindowValues : values

      benchmark(
        `interface overhead / minimum ${phase} (input = ${fixture}, width = ${width})`,
        async ({ bench, meta }) => {
          let firstWindow: number | undefined
          let checksum = 0
          const emit = (value: number, position: number): void => {
            checksum = (Math.imul(checksum, 31) + value) | 0
            checksum = (Math.imul(checksum, 31) + position) | 0

            if (phase === 'query') {
              firstWindow ??= performance.now()
            }
          }

          function scanChecksum(scan: MinimumScan) {
            checksum = 0
            firstWindow = undefined
            scan(input, width, compare, emit)
            return checksum
          }

          const expected = scanChecksum(baseline[1])

          if (phase === 'query') {
            assert.ok(firstWindow !== undefined, 'first-window timing boundary')
          }

          assert.strictEqual(scanChecksum(rescan[1]), expected, 'rescan')

          for (const [kind, scan] of layouts) {
            assert.strictEqual(scanChecksum(scan), expected, kind)
          }

          Object.assign(meta, {
            interfaceOverhead: {
              fixture,
              phase,
              invocationsPerSample: phase === 'build' ? BUILD_INVOCATIONS_PER_SAMPLE : 1,
              workload: 'minimum',
              values: values.length,
              width,
              forwardOnly,
              queries: values.length - width,
              options,
              order: 'baseline-last',
            },
          })

          const rows = [...layouts, rescan, ['baseline', baseline[1]] as const].map(([kind, scan]) =>
            bench(
              kind,
              phase === 'build'
                ? buildBatch(
                    () => scanChecksum(scan),
                    (value) => {
                      sink[0] = value
                    },
                  )
                : () => {
                    sink[0] = scanChecksum(scan)
                    return { overriddenDuration: performance.now() - firstWindow! }
                  },
            ),
          )

          await bench.compare(...rows, options)
        },
      )
    }
  }
}

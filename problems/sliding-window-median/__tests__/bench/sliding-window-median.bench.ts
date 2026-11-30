import { BUILD_INVOCATIONS_PER_SAMPLE, buildBatch } from '../../../../scripts/benchmarks/overhead-build.mjs'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import type { FrequencyTable } from 'knotkit/frequency-table'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  FREQUENCY_TABLE_KINDS,
  FREQUENCY_TABLE_PRESETS,
  type MedianScan,
  sortWindowMedians,
  sortedArrayMedians,
} from 'src'
import { assertOrderedValues } from 'src/errors'
import { boundedFixtures, loadFixtures, wideWidths, widths } from '../support/fixtures'
import { maintainedScans, scans } from '../support/scans'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const boundedKeyCounts = new Map(boundedFixtures().map(({ name, keyCount }) => [name, keyCount]))

function frequencyMedians(create: (capacity: number) => FrequencyTable, keyCount: number): MedianScan {
  return (values, width, emit) => {
    assertOrderedValues(values)
    const table = create(keyCount)
    const rank = Math.floor((width - 1) / 2)

    for (let index = 0; index < values.length; index++) {
      if (index >= width) {
        table.add(values[index - width], -1)
      }

      table.add(values[index])

      if (index >= width - 1) {
        emit(table.at(rank))
      }
    }
  }
}

for (const { name: fixture, load } of loadFixtures()) {
  const values = load()
  const keyCount = boundedKeyCounts.get(fixture)
  const frequencyRows =
    keyCount === undefined
      ? []
      : FREQUENCY_TABLE_KINDS.map((kind) => [kind, frequencyMedians(FREQUENCY_TABLE_PRESETS[kind], keyCount)] as const)
  const [, ...orderedRows] = maintainedScans
  const layouts = [...orderedRows, ...frequencyRows]
  const options = { iterations: 10, time: 0, warmupIterations: 3, warmupTime: 0 } as const

  for (const width of widths) {
    benchmark(`sliding-window median (input = ${fixture}, width = ${width})`, async ({ bench }) => {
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

    let oracle: number | undefined
    const firstWindowValues = values.slice(0, width)

    for (const phase of ['build', 'query'] as const) {
      const input = phase === 'build' ? firstWindowValues : values

      benchmark(
        `interface overhead / median ${phase} (input = ${fixture}, width = ${width})`,
        async ({ bench, meta }) => {
          let firstWindow: number | undefined
          let checksum = 0
          const emit = (value: number): void => {
            checksum = (Math.imul(checksum, 31) + value) | 0

            if (phase === 'query') {
              firstWindow ??= performance.now()
            }
          }

          function scanChecksum(scan: MedianScan) {
            checksum = 0
            firstWindow = undefined
            scan(input, width, emit)
            return checksum
          }

          const expected = scanChecksum(sortedArrayMedians)

          if (phase === 'query') {
            assert.ok(firstWindow !== undefined, 'first-window timing boundary')
          }

          if (phase === 'query' && !wideWidths.includes(width)) {
            oracle ??= scanChecksum(sortWindowMedians)
            assert.strictEqual(expected, oracle, 'sort-each-window oracle')
          }

          for (const [kind, scan] of layouts) {
            assert.strictEqual(scanChecksum(scan), expected, kind)
          }

          Object.assign(meta, {
            interfaceOverhead: {
              fixture,
              phase,
              invocationsPerSample: phase === 'build' ? BUILD_INVOCATIONS_PER_SAMPLE : 1,
              workload: 'median',
              values: values.length,
              width,
              keyCount,
              queries: values.length - width,
              options,
              order: 'baseline-first',
            },
          })

          const rows = [['baseline', sortedArrayMedians] as const, ...layouts].map(([kind, scan]) =>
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

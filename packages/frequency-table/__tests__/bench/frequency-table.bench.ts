import { benchmarkSink, layoutRows, benchmarkTest } from 'knotkit/testing'
import { FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS } from '../../src'
import { test } from 'bun:test'

const benchmark = benchmarkTest(test)

const capacity = 4096
const keys = Array.from({ length: 512 }, (_, i) => (i * 1543) % capacity)
const sink = benchmarkSink()

benchmark('prefixSum (capacity = 4096, point updates and reads = 512)', async ({ bench }) => {
  const counts = new Uint32Array(capacity)
  const baseline = bench('flat histogram', () => {
    let sum = 0

    for (const key of keys) {
      counts[key]++

      for (let i = 0; i <= key; i++) {
        sum += counts[i]
      }
    }

    counts.fill(0)
    sink[0] = sum
  })
  const rows = layoutRows(FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS).map(([kind, create]) => {
    const table = create(capacity)

    return bench(kind, () => {
      let sum = 0

      for (const key of keys) {
        table.add(key)
        sum += table.prefixSum(key + 1)
      }

      table.clear()
      sink[0] = sum
    })
  })

  await bench.compare(baseline, ...rows)
})

benchmark('count (capacity = 4096, point reads = 512)', async ({ bench }) => {
  const counts = Uint32Array.from({ length: capacity }, (_, key) => key % 7)
  const baseline = bench('flat histogram', () => {
    let sum = 0

    for (const key of keys) {
      sum += counts[key]
    }

    sink[0] = sum
  })
  const rows = layoutRows(FREQUENCY_TABLE_KINDS, __FREQUENCY_TABLE_LAYOUTS).map(([kind, create]) => {
    const table = create(capacity)

    for (const [key, count] of counts.entries()) {
      table.add(key, count)
    }

    return bench(kind, () => {
      let sum = 0

      for (const key of keys) {
        sum += table.count(key)
      }

      sink[0] = sum
    })
  })

  await bench.compare(baseline, ...rows)
})

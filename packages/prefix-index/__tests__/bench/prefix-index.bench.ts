import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { describe, test } from 'bun:test'
import { prefixIndex } from '../../src'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const input = Array.from(
  { length: 8192 },
  (_, id) => `topic-${String(id % 32).padStart(2, '0')}-${String(id).padStart(4, '0')}`,
)
const sorted = input.toSorted()
const index = prefixIndex(input)
const prefix = 'topic-30-'
const limit = 8
const options = { iterations: 200, time: 0, warmupIterations: 20, warmupTime: 0 } as const

describe('prefixIndex', () => {
  benchmark('keysWithPrefix (keys = 8192, limit = 8)', async ({ bench }) => {
    await bench.compare(
      bench('binary search and bounded walk', () => {
        let total = 0

        for (const key of index.keysWithPrefix(prefix, limit)) {
          total += key.length
        }

        sink[0] = total
      }),
      bench('sorted scan with early exit', () => {
        let count = 0
        let total = 0

        for (const key of sorted) {
          if (key.startsWith(prefix)) {
            total += key.length
            count += 1

            if (count === limit) {
              break
            }
          }
        }

        sink[0] = total
      }),
      options,
    )
  })
})

import { numberOrder } from 'knotkit/heap'
import { invertedIndex } from 'knotkit/inverted-index'
import { benchmarkSink } from 'knotkit/testing'
import { test } from 'vitest'
import { mergeSorted } from '../../src'

const records = Array.from({ length: 32_768 }, (_, id) => [id % 8])
const index = invertedIndex(records, (keys) => keys)
const keys = [0, 1, 2, 3, 4, 5, 6, 7]
const sink = benchmarkSink()

test('mergeSorted (source = posting lists, sources = 8, prefix = 32)', async ({ bench }) => {
  await bench.compare(
    bench('lazy merge', () => {
      let sum = 0
      let count = 0
      for (const id of mergeSorted(numberOrder, keys.map(index.postings))) {
        sum += id
        count += 1
        if (count === 32) {
          break
        }
      }
      sink[0] = sum
    }),
    bench('materialize and sort', () => {
      const ids = keys.flatMap((key) => Array.from(index.postings(key)))
      // oxlint-disable-next-line unicorn/no-array-sort -- This array is the baseline sorting buffer.
      ids.sort(numberOrder)
      sink[0] = ids.slice(0, 32).reduce((sum, id) => sum + id, 0)
    }),
    { iterations: 100, time: 0, warmupIterations: 10, warmupTime: 0 },
  )
})

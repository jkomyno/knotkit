import { numberOrder } from 'knotkit/heap'
import { invertedIndex } from 'knotkit/inverted-index'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { mergeSorted, mergeSortedAsync } from '../../src'

const benchmark = benchmarkTest(test)

const records = Array.from({ length: 32_768 }, (_, id) => [id % 8])
const index = invertedIndex(records, (keys) => keys)
const keys = [0, 1, 2, 3, 4, 5, 6, 7]
const sink = benchmarkSink()

/** Stand in for a remote block stream: every posting arrives after a microtask. */
async function* asyncPostings(key: number): AsyncGenerator<number> {
  for (const id of index.postings(key)) {
    await Promise.resolve()
    yield id
  }
}

benchmark('mergeSorted (source = posting lists, sources = 8, prefix = 32)', async ({ bench }) => {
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

benchmark('mergeSortedAsync (source = async posting lists, sources = 8, prefix = 32)', async ({ bench }) => {
  await bench.compare(
    bench('lazy async merge', async () => {
      let sum = 0
      let count = 0

      for await (const id of mergeSortedAsync(numberOrder, keys.map(asyncPostings))) {
        sum += id
        count += 1

        if (count === 32) {
          break
        }
      }

      sink[0] = sum
    }),
    bench('drain async and sort', async () => {
      const ids: number[] = []

      for (const key of keys) {
        ids.push(...(await Array.fromAsync(asyncPostings(key))))
      }

      // oxlint-disable-next-line unicorn/no-array-sort -- This array is the baseline sorting buffer.
      ids.sort(numberOrder)
      sink[0] = ids.slice(0, 32).reduce((sum, id) => sum + id, 0)
    }),
    { iterations: 20, time: 0, warmupIterations: 2, warmupTime: 0 },
  )
})

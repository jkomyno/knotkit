import { Heap } from 'heap-js'
import { test } from 'vitest'
import { minKPriorityQueue, minPriorityQueue, numberOrder } from '../../src'
import { BENCH_OPTIONS, LARGE_BENCH_OPTIONS, sink } from './bench-support'
import { randomArray } from './random-array'

interface Entry {
  readonly key: number
  readonly value: number
}

const entryComparator = (a: Entry, b: Entry): number => a.key - b.key

const LARGE_UPDATE_KEY_BENCHMARK_TIMEOUT = 360_000

for (const N of [1_000, 10_000]) {
  const data = randomArray(N)
  const options = N === 1_000 ? BENCH_OPTIONS : LARGE_BENCH_OPTIONS
  const entries: readonly (readonly [number, number])[] = data.map((key, value) => [key, value])
  const updates: readonly (readonly [number, number])[] = randomArray(N, 7).map((key, value) => [key, value])

  test(`construction and drain (N = ${N.toLocaleString()}, fresh queue per iteration)`, async ({ bench }) => {
    await bench.compare(
      bench('closure binary PQ', () => {
        const pq = minPriorityQueue(numberOrder, entries)

        let checksum = 0

        while (pq.size > 0) {
          checksum += pq.pop()
        }

        sink[0] = checksum
      }),
      bench('closure k=4 PQ', () => {
        const pq = minKPriorityQueue(4, numberOrder, entries)

        let checksum = 0

        while (pq.size > 0) {
          checksum += pq.pop()
        }

        sink[0] = checksum
      }),
      bench('heap-js reference', () => {
        const heapEntries: Entry[] = entries.map(([key, value]) => ({ key, value }))
        const pq = new Heap(entryComparator)

        pq.init(heapEntries)
        let checksum = 0

        while (!pq.isEmpty()) {
          checksum += (pq.pop() as Entry).value
        }

        sink[0] = checksum
      }),
      options,
    )
  })

  test(
    `updateKey sweep (N = ${N.toLocaleString()}, build + N updates combined, fresh queue per iteration)`,
    async ({ bench }) => {
      await bench.compare(
        bench('closure binary PQ', () => {
          const pq = minPriorityQueue(numberOrder, entries)

          for (const [key, value] of updates) {
            pq.updateKey(key, value)
          }

          sink[0] = pq.size
        }),
        bench('closure k=4 PQ', () => {
          const pq = minKPriorityQueue(4, numberOrder, entries)

          for (const [key, value] of updates) {
            pq.updateKey(key, value)
          }

          sink[0] = pq.size
        }),
        bench('heap-js reference (remove+push, unindexed)', () => {
          const pq = new Heap(entryComparator)
          const byValue = new Map<number, Entry>()
          const heapEntries: Entry[] = entries.map(([key, value]) => {
            const entry = { key, value }

            byValue.set(value, entry)
            return entry
          })

          pq.init(heapEntries)

          for (const [key, value] of updates) {
            const oldEntry = byValue.get(value)

            if (oldEntry === undefined) {
              throw new Error('missing entry')
            }

            pq.remove(oldEntry)
            const newEntry: Entry = { key, value }

            byValue.set(value, newEntry)
            pq.push(newEntry)
          }

          sink[0] = pq.length
        }),
        options,
      )
    },
    N === 10_000 ? LARGE_UPDATE_KEY_BENCHMARK_TIMEOUT : 60_000,
  )
}

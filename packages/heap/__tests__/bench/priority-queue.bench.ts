import assert from 'node:assert/strict'
import { benchmarkTest } from 'knotkit/testing'
import { Heap } from 'heap-js'
import { test } from 'bun:test'
import {
  type BinaryHeap,
  type BinaryPriorityQueue,
  minBinaryHeap,
  minKPriorityQueue,
  minPriorityQueue,
  numberOrder,
} from '../../src'
import { BENCH_OPTIONS, LARGE_BENCH_OPTIONS, sink } from './bench-support'
import { randomArray } from './random-array'

const benchmark = benchmarkTest(test)

interface Entry {
  readonly key: number
  readonly value: number
}

const entryComparator = (a: Entry, b: Entry): number => a.key - b.key

for (const N of [1_000, 10_000]) {
  const data = randomArray(N)
  const options = N === 1_000 ? BENCH_OPTIONS : LARGE_BENCH_OPTIONS
  const entries: readonly (readonly [number, number])[] = data.map((key, value) => [key, value])
  const updates: readonly (readonly [number, number])[] = randomArray(N, 7).map((key, value) => [key, value])

  benchmark(`construction and drain (N = ${N.toLocaleString()}, fresh queue per iteration)`, async ({ bench }) => {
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

  benchmark(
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
  )
}

benchmark('cancel and drain (jobs = 10000, canceled = 5000)', async ({ bench, meta }) => {
  type Job = readonly [key: number, id: number]

  const jobCount = 10_000
  const jobs = randomArray(jobCount).map((key, id): Job => [key * jobCount + id, id])
  const canceled = jobs.filter(([, id]) => id % 2 === 0).map(([, id]) => id)
  const byKey = (a: Job, b: Job): number => numberOrder(a[0], b[0])
  const survivors = jobs.filter(([, id]) => id % 2 !== 0).toSorted(byKey)
  const expectedDigest = survivors.reduce((digest, [, id]) => (digest * 31 + id) | 0, 0)

  let indexed: BinaryPriorityQueue<number, number>
  let lazy: BinaryHeap<Job>
  let canceledIds: Set<number>
  let entriesAfterCancel: number
  let emitted: number

  function checkDrain(expectedEntries: number): void {
    assert.equal(entriesAfterCancel, expectedEntries)
    assert.equal(emitted, survivors.length)
    assert.equal(sink[0], expectedDigest)
  }

  meta.entriesAfterCancel = { indexed: survivors.length, lazy: jobs.length }

  await bench.compare(
    bench(
      'indexed delete',
      {
        beforeEach: () => {
          indexed = minPriorityQueue(numberOrder, jobs)
        },
        afterEach: () => checkDrain(survivors.length),
      },
      () => {
        for (const id of canceled) {
          indexed.delete(id)
        }

        entriesAfterCancel = indexed.size
        emitted = 0
        let digest = 0

        while (indexed.size > 0) {
          digest = (digest * 31 + indexed.pop()) | 0
          emitted++
        }

        sink[0] = digest
      },
    ),
    bench(
      'lazy cancellation set',
      {
        beforeEach: () => {
          lazy = minBinaryHeap(byKey, jobs)
          canceledIds = new Set()
        },
        afterEach: () => checkDrain(jobs.length),
      },
      () => {
        for (const id of canceled) {
          canceledIds.add(id)
        }

        entriesAfterCancel = lazy.size
        emitted = 0
        let digest = 0

        while (lazy.size > 0) {
          const [, id] = lazy.pop()

          if (!canceledIds.has(id)) {
            digest = (digest * 31 + id) | 0
            emitted++
          }
        }

        sink[0] = digest
      },
    ),
    LARGE_BENCH_OPTIONS,
  )
})

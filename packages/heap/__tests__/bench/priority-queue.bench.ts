import { Heap } from 'heap-js'
import { test } from 'vitest'
import { minKPriorityQueue, minPriorityQueue, numberOrder } from 'src'
import { BENCH_OPTIONS, LARGE_BENCH_OPTIONS, benchmarkSink } from './bench-support'
import { randomArray } from './random-array'

/** `{key, value}` entry compared by key, mirroring the closure PQ's overlay-free layout. */
interface Entry {
  readonly key: number
  readonly value: number
}

/** Min-heap comparator over `Entry`, comparing by key only. */
const entryComparator = (a: Entry, b: Entry): number => a.key - b.key

/** Comparison rows run serially inside one test, so the large update sweep needs a shared timeout. */
const LARGE_UPDATE_KEY_BENCHMARK_TIMEOUT = 360_000

for (const N of [1_000, 10_000]) {
  const data = randomArray(N)
  const options = N === 1_000 ? BENCH_OPTIONS : LARGE_BENCH_OPTIONS

  /** `[key, value]` entries: keys from the seeded array, values are indices. */
  const entries: readonly (readonly [number, number])[] = data.map((key, value) => [key, value])

  /**
   * Pre-generated replacement keys for the updateKey sweep: every value gets
   * a fresh pseudo-random key drawn from a second seeded stream, so each
   * update dispatches a real sift rather than the comparator-equal O(1)
   * path. Rebuilding the queue inside the timed body keeps every iteration
   * sweeping from the same starting layout.
   */
  const updates: readonly (readonly [number, number])[] = randomArray(N, 7).map((key, value) => [key, value])

  test(`construction and drain (N = ${N.toLocaleString()}, fresh queue per iteration)`, async ({ bench }) => {
    await bench.compare(
      bench('closure binary PQ', () => {
        const pq = minPriorityQueue(numberOrder, entries)
        let checksum = 0
        while (pq.size > 0) {
          checksum += pq.pop()
        }
        benchmarkSink[0] = checksum
      }),
      bench('closure k=4 PQ', () => {
        const pq = minKPriorityQueue(4, numberOrder, entries)
        let checksum = 0
        while (pq.size > 0) {
          checksum += pq.pop()
        }
        benchmarkSink[0] = checksum
      }),
      bench('heap-js reference', () => {
        const heapEntries: Entry[] = entries.map(([key, value]) => ({ key, value }))
        const pq = new Heap(entryComparator)
        pq.init(heapEntries)
        let checksum = 0
        while (!pq.isEmpty()) {
          checksum += (pq.pop() as Entry).value
        }
        benchmarkSink[0] = checksum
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
          benchmarkSink[0] = pq.size
        }),
        bench('closure k=4 PQ', () => {
          const pq = minKPriorityQueue(4, numberOrder, entries)
          for (const [key, value] of updates) {
            pq.updateKey(key, value)
          }
          benchmarkSink[0] = pq.size
        }),
        /**
         * heap-js has no indexed decrease-key, so the honest baseline for a
         * generic heap library without a value-to-entry index is `remove` (an
         * O(n) scan by object identity via `Heap.defaultIsEqual`, `a === b`)
         * followed by `push`. The `Map<number, Entry>` below tracks each
         * value's *current entry object* (not an index) purely so the timed
         * body can hand `remove` the right object identity to find.
         */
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
          benchmarkSink[0] = pq.length
        }),
        options,
      )
    },
    N === 10_000 ? LARGE_UPDATE_KEY_BENCHMARK_TIMEOUT : 60_000,
  )
}

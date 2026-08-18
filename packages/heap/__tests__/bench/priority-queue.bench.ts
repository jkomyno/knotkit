import { bench, describe } from 'vitest'
import { minKPriorityQueue, minPriorityQueue, numberOrder } from 'src'
import { randomArray } from './random-array'
import { oldMinPriorityQueue } from './reference/old-priority-queue'

/**
 * Scratch slot that every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
const benchmarkSink = new Float64Array(1)

/** Sample counts scaled to the workload. */
const BENCH_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

/** Lower sample count for the 10_000-element workloads. */
const LARGE_BENCH_OPTIONS = {
  iterations: 40,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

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

  describe(`construction and drain (N = ${N.toLocaleString()}, fresh queue per iteration)`, () => {
    bench(
      'closure binary PQ',
      () => {
        const pq = minPriorityQueue(numberOrder, entries)
        let checksum = 0
        while (!pq.isEmpty()) {
          checksum += pq.pop()
        }
        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'closure k=4 PQ',
      () => {
        const pq = minKPriorityQueue(4, numberOrder, entries)
        let checksum = 0
        while (!pq.isEmpty()) {
          checksum += pq.pop()
        }
        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'vendored class PQ (KTD4 baseline)',
      () => {
        const pq = oldMinPriorityQueue(numberOrder, entries)
        let checksum = 0
        while (!pq.isEmpty()) {
          checksum += pq.pop()
        }
        benchmarkSink[0] = checksum
      },
      options,
    )
  })

  describe(`updateKey sweep (N = ${N.toLocaleString()}, build + N updates combined, fresh queue per iteration)`, () => {
    bench(
      'closure binary PQ',
      () => {
        const pq = minPriorityQueue(numberOrder, entries)
        for (const [key, value] of updates) {
          pq.updateKey(key, value)
        }
        benchmarkSink[0] = pq.size
      },
      options,
    )

    bench(
      'closure k=4 PQ',
      () => {
        const pq = minKPriorityQueue(4, numberOrder, entries)
        for (const [key, value] of updates) {
          pq.updateKey(key, value)
        }
        benchmarkSink[0] = pq.size
      },
      options,
    )

    bench(
      'vendored class PQ (KTD4 baseline)',
      () => {
        const pq = oldMinPriorityQueue(numberOrder, entries)
        for (const [key, value] of updates) {
          pq.updateKey(key, value)
        }
        benchmarkSink[0] = pq.size
      },
      options,
    )
  })
}

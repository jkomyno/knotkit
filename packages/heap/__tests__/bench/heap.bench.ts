import { bench, describe } from 'vitest'
import { minBinaryHeap, minKHeap, numberOrder } from 'src'
import { randomArray } from './random-array'
import { oldMinBinaryHeap } from './reference/old-binary-heap'

/**
 * Scratch slot that every timed body writes a checksum into, so the optimiser
 * cannot drop work whose result is otherwise unobserved.
 */
const benchmarkSink = new Float64Array(1)

/** Sample counts scaled to the workload: whole-structure operations per body. */
const BENCH_OPTIONS = {
  iterations: 200,
  time: 0,
  warmupIterations: 20,
  warmupTime: 0,
} as const

/** Lower sample count for the 10_000-element drain workloads. */
const LARGE_BENCH_OPTIONS = {
  iterations: 40,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

for (const N of [1_000, 10_000]) {
  const data = randomArray(N)
  const options = N === 1_000 ? BENCH_OPTIONS : LARGE_BENCH_OPTIONS

  describe(`construction (N = ${N.toLocaleString()})`, () => {
    bench(
      'closure BinaryHeap (Floyd)',
      () => {
        const heap = minBinaryHeap(numberOrder, data)
        benchmarkSink[0] = heap.size
      },
      options,
    )

    bench(
      'closure KHeap(4) (Floyd)',
      () => {
        const heap = minKHeap(4, numberOrder, data)
        benchmarkSink[0] = heap.size
      },
      options,
    )

    bench(
      'vendored class BinaryHeap (Floyd, KTD4 baseline)',
      () => {
        const heap = oldMinBinaryHeap(numberOrder, data)
        benchmarkSink[0] = heap.size
      },
      options,
    )

    bench(
      'copy-and-sort baseline',
      () => {
        const sorted = [...data].toSorted((a, b) => a - b)
        benchmarkSink[0] = sorted.length
      },
      options,
    )
  })

  describe(`push N (N = ${N.toLocaleString()}, fresh heap per iteration)`, () => {
    bench(
      'closure BinaryHeap',
      () => {
        const heap = minBinaryHeap(numberOrder)
        for (let i = 0; i < N; i++) {
          heap.push(data[i])
        }
        benchmarkSink[0] = heap.size
      },
      options,
    )

    bench(
      'closure KHeap(4)',
      () => {
        const heap = minKHeap(4, numberOrder)
        for (let i = 0; i < N; i++) {
          heap.push(data[i])
        }
        benchmarkSink[0] = heap.size
      },
      options,
    )

    bench(
      'vendored class BinaryHeap (KTD4 baseline)',
      () => {
        const heap = oldMinBinaryHeap(numberOrder)
        for (let i = 0; i < N; i++) {
          heap.push(data[i])
        }
        benchmarkSink[0] = heap.size
      },
      options,
    )
  })

  describe(`construct-and-drain, combined (N = ${N.toLocaleString()}, fresh structures per iteration)`, () => {
    bench(
      'closure BinaryHeap',
      () => {
        const heap = minBinaryHeap(numberOrder, data)
        let checksum = 0
        while (!heap.isEmpty()) {
          checksum += heap.pop()
        }
        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'closure KHeap(4)',
      () => {
        const heap = minKHeap(4, numberOrder, data)
        let checksum = 0
        while (!heap.isEmpty()) {
          checksum += heap.pop()
        }
        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'vendored class BinaryHeap (KTD4 baseline)',
      () => {
        const heap = oldMinBinaryHeap(numberOrder, data)
        let checksum = 0
        while (!heap.isEmpty()) {
          checksum += heap.pop()
        }
        benchmarkSink[0] = checksum
      },
      options,
    )

    bench(
      'copy-and-sort baseline (sort, then index-walk)',
      () => {
        const sorted = [...data].toSorted((a, b) => a - b)
        let checksum = 0
        for (let i = 0; i < sorted.length; i++) {
          checksum += sorted[i]
        }
        benchmarkSink[0] = checksum
      },
      options,
    )
  })
}

/**
 * Dispatch-shape probe: one instance reused across iterations (drain, then
 * refill), so the benchmark's call sites see a single function identity
 * instead of a fresh factory result every iteration. This isolates the
 * per-call dispatch cost the fresh-structure rows above include, and it is
 * the committed evidence behind the README's single-instance comparison.
 */
{
  const N = 10_000
  const data = randomArray(N)
  const closureHeap = minBinaryHeap(numberOrder, data)
  const classHeap = oldMinBinaryHeap(numberOrder, data)

  describe(`single-instance drain and refill (N = ${N.toLocaleString()}, one instance, stable call sites)`, () => {
    bench(
      'closure BinaryHeap',
      () => {
        while (!closureHeap.isEmpty()) {
          closureHeap.pop()
        }
        for (let i = 0; i < N; i++) {
          closureHeap.push(data[i])
        }
      },
      BENCH_OPTIONS,
    )

    bench(
      'vendored class BinaryHeap (KTD4 baseline)',
      () => {
        while (!classHeap.isEmpty()) {
          classHeap.pop()
        }
        for (let i = 0; i < N; i++) {
          classHeap.push(data[i])
        }
      },
      BENCH_OPTIONS,
    )
  })
}

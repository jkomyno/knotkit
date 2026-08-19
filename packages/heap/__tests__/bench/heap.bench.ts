import { Heap } from 'heap-js'
import { bench, describe } from 'vitest'
import { minBinaryHeap, minKHeap, numberOrder } from 'src'
import { BENCH_OPTIONS, LARGE_BENCH_OPTIONS, benchmarkSink } from './bench-support'
import { randomArray } from './random-array'

/** Min-heap comparator matching `numberOrder`'s ascending sense. */
const numberComparator = (a: number, b: number): number => a - b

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
      'heap-js reference (Floyd)',
      () => {
        const heap = new Heap(numberComparator)
        heap.init(data)
        benchmarkSink[0] = heap.length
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
      'heap-js reference',
      () => {
        const heap = new Heap(numberComparator)
        for (let i = 0; i < N; i++) {
          heap.push(data[i])
        }
        benchmarkSink[0] = heap.length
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
      'heap-js reference',
      () => {
        const heap = new Heap(numberComparator)
        heap.init(data)
        let checksum = 0
        while (!heap.isEmpty()) {
          checksum += heap.pop() as number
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
  const referenceHeap = new Heap(numberComparator)
  referenceHeap.init(data)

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
      'heap-js reference',
      () => {
        while (!referenceHeap.isEmpty()) {
          referenceHeap.pop()
        }
        for (let i = 0; i < N; i++) {
          referenceHeap.push(data[i])
        }
      },
      BENCH_OPTIONS,
    )
  })
}

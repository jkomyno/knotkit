import { Heap } from 'heap-js'
import { test } from 'vitest'
import { minBinaryHeap, minKHeap, numberOrder } from 'src'
import { BENCH_OPTIONS, LARGE_BENCH_OPTIONS, sink } from './bench-support'
import { randomArray } from './random-array'

/** Min-heap comparator matching `numberOrder`'s ascending sense. */
const numberComparator = (a: number, b: number): number => a - b

for (const N of [1_000, 10_000]) {
  const data = randomArray(N)
  const options = N === 1_000 ? BENCH_OPTIONS : LARGE_BENCH_OPTIONS

  test(`construction (N = ${N.toLocaleString()})`, async ({ bench }) => {
    await bench.compare(
      bench('closure BinaryHeap (Floyd)', () => {
        const heap = minBinaryHeap(numberOrder, data)
        sink[0] = heap.size
      }),
      bench('closure KHeap(4) (Floyd)', () => {
        const heap = minKHeap(4, numberOrder, data)
        sink[0] = heap.size
      }),
      bench('heap-js reference (Floyd)', () => {
        const heap = new Heap(numberComparator)
        heap.init(data)
        sink[0] = heap.length
      }),
      bench('copy-and-sort baseline', () => {
        const sorted = [...data].toSorted((a, b) => a - b)
        sink[0] = sorted.length
      }),
      options,
    )
  })

  test(`push N (N = ${N.toLocaleString()}, fresh heap per iteration)`, async ({ bench }) => {
    await bench.compare(
      bench('closure BinaryHeap', () => {
        const heap = minBinaryHeap(numberOrder)
        for (let i = 0; i < N; i++) {
          heap.push(data[i])
        }
        sink[0] = heap.size
      }),
      bench('closure KHeap(4)', () => {
        const heap = minKHeap(4, numberOrder)
        for (let i = 0; i < N; i++) {
          heap.push(data[i])
        }
        sink[0] = heap.size
      }),
      bench('heap-js reference', () => {
        const heap = new Heap(numberComparator)
        for (let i = 0; i < N; i++) {
          heap.push(data[i])
        }
        sink[0] = heap.length
      }),
      options,
    )
  })

  test(`construct-and-drain, combined (N = ${N.toLocaleString()}, fresh structures per iteration)`, async ({
    bench,
  }) => {
    await bench.compare(
      bench('closure BinaryHeap', () => {
        const heap = minBinaryHeap(numberOrder, data)
        let checksum = 0
        while (heap.size > 0) {
          checksum += heap.pop()
        }
        sink[0] = checksum
      }),
      bench('closure KHeap(4)', () => {
        const heap = minKHeap(4, numberOrder, data)
        let checksum = 0
        while (heap.size > 0) {
          checksum += heap.pop()
        }
        sink[0] = checksum
      }),
      bench('heap-js reference', () => {
        const heap = new Heap(numberComparator)
        heap.init(data)
        let checksum = 0
        while (!heap.isEmpty()) {
          checksum += heap.pop() as number
        }
        sink[0] = checksum
      }),
      bench('copy-and-sort baseline (sort, then index-walk)', () => {
        const sorted = [...data].toSorted((a, b) => a - b)
        let checksum = 0
        for (let i = 0; i < sorted.length; i++) {
          checksum += sorted[i]
        }
        sink[0] = checksum
      }),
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

  test(`single-instance drain and refill (N = ${N.toLocaleString()}, one instance, stable call sites)`, async ({
    bench,
  }) => {
    await bench.compare(
      bench('closure BinaryHeap', () => {
        while (closureHeap.size > 0) {
          closureHeap.pop()
        }
        for (let i = 0; i < N; i++) {
          closureHeap.push(data[i])
        }
      }),
      bench('heap-js reference', () => {
        while (!referenceHeap.isEmpty()) {
          referenceHeap.pop()
        }
        for (let i = 0; i < N; i++) {
          referenceHeap.push(data[i])
        }
      }),
      BENCH_OPTIONS,
    )
  })
}

test('top-k admitted replacements (k = 32, replacements = 4096)', async ({ bench }) => {
  const initial = Array.from({ length: 32 }, (_, i) => i)
  const stream = Array.from({ length: 4096 }, (_, i) => initial.length + i)
  await bench.compare(
    bench('pop then push', () => {
      const heap = minBinaryHeap(numberOrder, initial)
      let sum = 0
      for (const value of stream) {
        sum += heap.pop()
        heap.push(value)
      }
      sink[0] = sum
    }),
    bench('replaceRoot', () => {
      const heap = minBinaryHeap(numberOrder, initial)
      let sum = 0
      for (const value of stream) {
        sum += heap.replaceRoot(value)
      }
      sink[0] = sum
    }),
    BENCH_OPTIONS,
  )
})

import { Heap } from 'heap-js'
import { layoutRows, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  type PriorityQueue,
  DENSE_INTEGER_PRIORITY_QUEUE_KINDS,
  __DENSE_INTEGER_PRIORITY_QUEUE_LAYOUTS,
  minBinaryHeap,
  minKHeap,
  minKPriorityQueue,
  minPriorityQueue,
  numberOrder,
} from '../../src'
import { BENCH_OPTIONS, LARGE_BENCH_OPTIONS, sink } from './bench-support'
import { randomArray } from './random-array'

const benchmark = benchmarkTest(test)

const numberComparator = (a: number, b: number): number => a - b

for (const N of [1_000, 10_000]) {
  const data = randomArray(N)
  const options = N === 1_000 ? BENCH_OPTIONS : LARGE_BENCH_OPTIONS

  benchmark(`construction (N = ${N.toLocaleString()})`, async ({ bench }) => {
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
        const sorted = data.toSorted(numberComparator)

        sink[0] = sorted.length
      }),
      options,
    )
  })

  benchmark(`push N (N = ${N.toLocaleString()}, fresh heap per iteration)`, async ({ bench }) => {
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

  benchmark(
    `construct-and-drain, combined (N = ${N.toLocaleString()}, fresh structures per iteration)`,
    async ({ bench }) => {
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
          const sorted = data.toSorted(numberComparator)

          let checksum = 0

          for (let i = 0; i < sorted.length; i++) {
            checksum += sorted[i]
          }

          sink[0] = checksum
        }),
        options,
      )
    },
  )
}

{
  const N = 10_000
  const data = randomArray(N)
  const closureHeap = minBinaryHeap(numberOrder, data)
  const referenceHeap = new Heap(numberComparator)

  referenceHeap.init(data)

  benchmark(
    `single-instance drain and refill (N = ${N.toLocaleString()}, one instance, stable call sites)`,
    async ({ bench }) => {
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
    },
  )
}

benchmark('top-k admitted replacements (k = 32, replacements = 4096)', async ({ bench }) => {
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

benchmark('decrease and drain an indexed queue (dense domain = 1,000)', async ({ bench }) => {
  const count = 1_000
  const keys = randomArray(count)
  const entries = keys.map((key, value) => [key, value] as const)
  const rows: ReadonlyArray<readonly [string, () => PriorityQueue<number, number>]> = [
    ['binary-priority-queue-min', () => minPriorityQueue(numberOrder, entries)],
    ['k-priority-queue-min', () => minKPriorityQueue(4, numberOrder, entries)],
    ...layoutRows(DENSE_INTEGER_PRIORITY_QUEUE_KINDS, __DENSE_INTEGER_PRIORITY_QUEUE_LAYOUTS).map(
      ([kind, make]) => [kind, () => make(count, numberOrder, entries)] as const,
    ),
  ]
  const expected = keys.reduce((sum, key) => sum + key - 1, 0)
  const run = (make: () => PriorityQueue<number, number>): number => {
    const queue = make()

    for (let id = 0; id < count; id++) {
      queue.updateKey(keys[id] - 1, id)
    }

    let sum = 0

    while (queue.size > 0) {
      sum += queue.popEntry()[0]
    }

    return sum
  }

  for (const [kind, make] of rows) {
    assert.ok(Math.abs(run(make) - expected) <= 1e-6, kind)
  }

  await bench.compare(
    ...rows.map(([kind, make]) =>
      bench(kind, () => {
        sink[0] = run(make)
      }),
    ),
    BENCH_OPTIONS,
  )
})

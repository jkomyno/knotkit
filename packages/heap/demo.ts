import { minBinaryHeap, minKHeap, minKPriorityQueue, minPriorityQueue, numberOrder } from 'knotkit/heap'
import { splitmix32, uniformInt } from 'knotkit/prng'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const sizes = [32, 64, 128, 256, 512, 1024, 2048]

function run(): DemoResult {
  const rows = sizes.map((size) => {
    const random = splitmix32(42)
    const keys = Array.from({ length: size }, () => uniformInt(random, 1_000_000))
    const entries = keys.map((key, id) => [key, id] as const)
    let comparisons = 0
    const order = (left: number, right: number): number => {
      comparisons += 1
      return numberOrder(left, right)
    }

    const heaps = [minBinaryHeap(order, keys), minKHeap(4, order, keys)]
    const extractCounts = heaps.map((heap) => {
      comparisons = 0
      while (heap.size > 0) {
        heap.pop()
      }
      return comparisons / size
    })

    const queues = [minPriorityQueue(order, entries), minKPriorityQueue(4, order, entries)]
    const updateCounts = queues.map((queue) => {
      comparisons = 0
      for (let id = 0; id < size; id += 1) {
        queue.updateKey(-id - 1, id)
      }
      return comparisons / size
    })
    return { extractCounts, updateCounts, head: queues[0]?.peekEntry() }
  })
  const largest = rows.at(-1)

  return {
    summary: [
      `On 2,048 seeded keys, drain comparisons per pop are ${largest?.extractCounts.map((value) => value.toFixed(1)).join(' / ')} for 2 / 4 children.`,
      `Indexed updates move item ${largest?.head?.[1]} to priority ${largest?.head?.[0]} without inserting a second entry.`,
      'The plots count comparator calls after construction.',
    ],
    figures: [
      {
        id: 'heap-extraction',
        plots: [
          {
            title: 'Extracting all items from a min heap',
            xLabel: 'Initial heap size (items)',
            yLabel: 'Comparisons per pop',
            xScale: 'log',
            series: [
              { label: 'Binary heap', x: sizes, y: rows.map((row) => row.extractCounts[0] ?? 0) },
              { label: '4-ary heap', x: sizes, y: rows.map((row) => row.extractCounts[1] ?? 0) },
            ],
          },
        ],
      },
      {
        id: 'priority-updates',
        plots: [
          {
            title: 'Decreasing every priority by item identity',
            xLabel: 'Queue size (items)',
            yLabel: 'Comparisons per key update',
            xScale: 'log',
            series: [
              { label: 'Binary indexed queue', x: sizes, y: rows.map((row) => row.updateCounts[0] ?? 0) },
              { label: '4-ary indexed queue', x: sizes, y: rows.map((row) => row.updateCounts[1] ?? 0) },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Heap arity and indexed priority updates',
  context: 'A heap keeps the next item easy to find. An indexed priority queue also lets you change a queued priority.',
  build: run,
}

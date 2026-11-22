import { minBinaryHeap, minKHeap, minKPriorityQueue, minPriorityQueue, numberOrder } from 'knotkit/heap'
import { splitmix32, uniformInt } from 'knotkit/prng'
import type { Demo, DemoResult, Plot } from '../../scripts/demos/types'

const sizes = [32, 64, 128, 256, 512, 1024, 2048]

function count(value: number): string {
  return value.toLocaleString('en-US')
}

function percent(from: number, to: number): string {
  return `${Math.round(Math.abs(to / from - 1) * 100)}%`
}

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
  const [binaryPop = 0, quaternaryPop = 0] = largest?.extractCounts ?? []
  const [binaryUpdate = 0, quaternaryUpdate = 0] = largest?.updateCounts ?? []
  const largestSize = sizes.at(-1) ?? 0
  const sharedScale = {
    xLabel: 'Heap size (items)',
    xScale: 'log',
    yLimits: [0, 16],
  } as const
  const arity = (values: (row: (typeof rows)[number]) => readonly number[]): Plot['series'] =>
    ['Binary', '4-ary'].map((name, index) => {
      const y = rows.map((row) => values(row)[index] ?? 0)
      return { label: `${name}: ${y.at(-1)?.toFixed(1)}`, x: sizes, y }
    })

  return {
    summary: [
      `On ${count(largestSize)} seeded keys, drain comparisons per pop are ${largest?.extractCounts.map((value) => value.toFixed(1)).join(' / ')} for 2 / 4 children.`,
      `Indexed updates move item ${largest?.head?.[1]} to priority ${largest?.head?.[0]} without inserting a second entry.`,
      'The plots count comparator calls after construction.',
    ],
    figures: [
      {
        id: 'arity-trade-off',
        plots: [
          {
            ...sharedScale,
            title: `Pop: 4-ary makes ${percent(binaryPop, quaternaryPop)} more comparisons at ${count(largestSize)}`,
            yLabel: 'Comparisons per pop while draining',
            series: arity((row) => row.extractCounts),
          },
          {
            ...sharedScale,
            title: `Decrease key: 4-ary makes ${percent(binaryUpdate, quaternaryUpdate)} fewer at ${count(largestSize)}`,
            yLabel: 'Comparisons per indexed priority decrease',
            series: arity((row) => row.updateCounts),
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

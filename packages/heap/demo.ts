import { minBinaryHeap, minKHeap, minKPriorityQueue, minPriorityQueue, numberOrder } from 'knotkit/heap'
import { splitmix32, uniformInt } from 'knotkit/prng'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, Plot, RangeInput } from '../../scripts/demos/types'

const largestInput: RangeInput = {
  kind: 'range',
  id: 'largest',
  label: 'Largest heap',
  min: 256,
  max: 16_384,
  step: 1,
  value: 2048,
  scale: 'power-of-two',
}
const arityInput: RangeInput = {
  kind: 'range',
  id: 'arity',
  label: 'Children per node',
  min: 3,
  max: 8,
  step: 1,
  value: 4,
}

function count(value: number): string {
  return value.toLocaleString('en-US')
}

function percent(from: number, to: number): string {
  return `${Math.round(Math.abs(to / from - 1) * 100)}%`
}

function run(values?: DemoValues): DemoResult {
  const arity = readRange(arityInput, values)
  const sizes: number[] = []

  for (let size = 32; size <= readRange(largestInput, values); size *= 2) {
    sizes.push(size)
  }

  const rows = sizes.map((size) => {
    const random = splitmix32(42)
    const keys = Array.from({ length: size }, () => uniformInt(random, 1_000_000))
    const entries = keys.map((key, id) => [key, id] as const)

    let comparisons = 0
    const order = (left: number, right: number): number => {
      comparisons += 1
      return numberOrder(left, right)
    }
    const heaps = [minBinaryHeap(order, keys), minKHeap(arity, order, keys)]
    const extractCounts = heaps.map((heap) => {
      comparisons = 0

      while (heap.size > 0) {
        heap.pop()
      }

      return comparisons / size
    })
    const queues = [minPriorityQueue(order, entries), minKPriorityQueue(arity, order, entries)]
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
  const peak = Math.max(...rows.flatMap((row) => [...row.extractCounts, ...row.updateCounts]))
  const sharedScale = {
    xLabel: 'Heap size (items)',
    xScale: 'log',
    yLimits: [0, Math.max(16, Math.ceil(peak / 4) * 4)],
  } as const
  const wide = `${arity}-ary`
  const series = (pick: (row: (typeof rows)[number]) => readonly number[]): Plot['series'] =>
    ['Binary', wide].map((name, index) => {
      const y = rows.map((row) => pick(row)[index] ?? 0)

      return { label: `${name}: ${y.at(-1)?.toFixed(1)}`, x: sizes, y }
    })

  return {
    summary: [
      `On ${count(largestSize)} seeded keys, drain comparisons per pop are ${largest?.extractCounts.map((value) => value.toFixed(1)).join(' / ')} for 2 / ${arity} children.`,
      `Indexed updates move item ${largest?.head?.[1]} to priority ${largest?.head?.[0]} without inserting a second entry.`,
      'The plots count comparator calls after construction.',
    ],
    figures: [
      {
        id: 'arity-trade-off',
        plots: [
          {
            ...sharedScale,
            title: `Pop: ${wide} makes ${percent(binaryPop, quaternaryPop)} ${quaternaryPop >= binaryPop ? 'more' : 'fewer'} comparisons at ${count(largestSize)}`,
            yLabel: 'Comparisons per pop while draining',
            series: series((row) => row.extractCounts),
          },
          {
            ...sharedScale,
            title: `Decrease key: ${wide} makes ${percent(binaryUpdate, quaternaryUpdate)} ${quaternaryUpdate <= binaryUpdate ? 'fewer' : 'more'} at ${count(largestSize)}`,
            yLabel: 'Comparisons per indexed priority decrease',
            series: series((row) => row.updateCounts),
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Heap arity and indexed priority updates',
  context: 'A heap keeps the next item easy to find. An indexed priority queue also lets you change a queued priority.',
  inputs: [largestInput, arityInput],
  build: run,
}

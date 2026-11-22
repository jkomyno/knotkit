import { fenwickFrequencyTable, flatFrequencyTable } from 'knotkit/frequency-table'
import type { Demo, DemoResult, Plot } from '../../scripts/demos/types'

const capacities = Array.from({ length: 11 }, (_, index) => 2 ** (index + 3))
const largest = capacities.at(-1) ?? 8
const count = (value: number): string => value.toLocaleString('en-US')
const sharedScale = {
  xLabel: 'Capacity (keys)',
  xScale: 'log',
  yScale: 'log',
  yLimits: [0.8, largest * 1.25],
  xTicks: [8, 64, 512, largest].map((value) => ({ value, label: count(value) })),
  yTicks: [1, 10, 100, 1000, largest].map((value) => ({ value, label: count(value) })),
} as const

const flatReads = capacities.map((capacity) => capacity - 1)
const fenwickReads = capacities.map(Math.log2)
const prefixReads: Plot = {
  ...sharedScale,
  title: `Longest prefix: Fenwick reads ${fenwickReads.at(-1)} counters, flat ${count(flatReads.at(-1) ?? 0)}`,
  yLabel: 'Counters read for prefixSum(capacity − 1) (model)',
  series: [
    { label: `Flat: ${count(flatReads.at(-1) ?? 0)}`, x: capacities, y: flatReads, colorIndex: 1 },
    { label: `Fenwick: ${fenwickReads.at(-1)}`, x: capacities, y: fenwickReads, colorIndex: 0 },
  ],
}

const fenwickWrites = capacities.map((capacity) => 1 + Math.log2(capacity))
const pointWrites: Plot = {
  ...sharedScale,
  title: `One update: Fenwick writes ${fenwickWrites.at(-1)} counters, flat 1`,
  yLabel: 'Counters written for add(0) (model)',
  series: [
    { label: 'Flat: 1', x: capacities, y: capacities.map(() => 1), colorIndex: 1 },
    { label: `Fenwick: ${fenwickWrites.at(-1)}`, x: capacities, y: fenwickWrites, colorIndex: 0 },
  ],
}

function run(pointFirst = false): DemoResult {
  const output = [fenwickFrequencyTable, flatFrequencyTable].map((create) => {
    const table = create(largest)
    table.add(0, 3)
    table.add(largest / 2, 2)
    table.add(largest - 1, 1)
    return `${table.kind}: prefixSum(${largest - 1}) = ${table.prefixSum(largest - 1)}, count(0) = ${table.count(0)}.`
  })

  return {
    summary: [
      ...output,
      pointFirst
        ? 'The flat layout updates one counter. Fenwick updates the enclosing partial sums.'
        : 'The flat layout scans the prefix. Fenwick sums one partial counter per set bit in the prefix length.',
    ],
    figures: [
      {
        id: 'prefix-and-update-cost',
        plots: pointFirst ? [pointWrites, prefixReads] : [prefixReads, pointWrites],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Fenwick and flat frequency tables',
  context: 'A frequency table tracks counts by key. Fenwick stores partial sums to speed up range queries.',
  build: () => run(),
  choices: [
    { label: 'Prefix-sum growth', build: () => run() },
    { label: 'Point-update growth', build: () => run(true) },
  ],
}

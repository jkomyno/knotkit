import { fenwickFrequencyTable, flatFrequencyTable } from 'knotkit/frequency-table'
import type { Demo, DemoResult, Figure } from '../../scripts/demos/types'

const capacities = Array.from({ length: 11 }, (_, index) => 2 ** (index + 3))

const prefixReads: Figure = {
  id: 'prefix-sum-growth',
  plots: [
    {
      title: 'Prefix sums across a growing domain',
      xLabel: 'Capacity (keys)',
      yLabel: 'Counters read (model)',
      xScale: 'log',
      yScale: 'log',
      series: [
        { label: 'Flat', x: capacities, y: capacities.map((capacity) => capacity - 1) },
        { label: 'Fenwick', x: capacities, y: capacities.map(Math.log2) },
      ],
    },
  ],
}

const pointWrites: Figure = {
  id: 'point-update-growth',
  plots: [
    {
      title: 'A point update at the first key',
      xLabel: 'Capacity (keys)',
      yLabel: 'Counters updated (model)',
      xScale: 'log',
      series: [
        { label: 'Fenwick', x: capacities, y: capacities.map((capacity) => 1 + Math.log2(capacity)) },
        { label: 'Flat', x: capacities, y: capacities.map(() => 1) },
      ],
    },
  ],
}

function run(pointFirst = false): DemoResult {
  const capacity = capacities.at(-1) ?? 8
  const output = [fenwickFrequencyTable, flatFrequencyTable].map((create) => {
    const table = create(capacity)
    table.add(0, 3)
    table.add(capacity / 2, 2)
    table.add(capacity - 1, 1)
    return `${table.kind}: prefixSum(${capacity - 1}) = ${table.prefixSum(capacity - 1)}, count(0) = ${table.count(0)}.`
  })

  return {
    summary: [
      ...output,
      pointFirst
        ? 'The flat layout updates one counter. Fenwick updates the enclosing partial sums.'
        : 'The flat layout scans the prefix. Fenwick sums one partial counter per set bit in the prefix length.',
    ],
    figures: pointFirst ? [pointWrites, prefixReads] : [prefixReads, pointWrites],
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

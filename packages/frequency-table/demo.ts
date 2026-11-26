import { fenwickFrequencyTable, flatFrequencyTable } from 'knotkit/frequency-table'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, Plot, RangeInput, Tick } from '../../scripts/demos/types'

const largestInput: RangeInput = {
  kind: 'range',
  id: 'largest',
  label: 'Largest table',
  min: 64,
  max: 65_536,
  step: 1,
  value: 8192,
  scale: 'power-of-two',
}
const count = (value: number): string => value.toLocaleString('en-US')

function plots(largest: number): readonly [Plot, Plot] {
  const capacities: number[] = []

  for (let capacity = 8; capacity <= largest; capacity *= 2) {
    capacities.push(capacity)
  }

  const ticks = (values: readonly number[]): readonly Tick[] =>
    [...values.filter((value) => value < largest), largest].map((value) => ({ value, label: count(value) }))
  const sharedScale = {
    xLabel: 'Capacity (keys)',
    xScale: 'log',
    yScale: 'log',
    yLimits: [0.8, largest * 1.25],
    xTicks: ticks([8, 64, 512]),
    yTicks: ticks([1, 10, 100, 1000]),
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

  return [prefixReads, pointWrites]
}

function run(pointFirst: boolean, largest: number): DemoResult {
  const output = [fenwickFrequencyTable, flatFrequencyTable].map((create) => {
    const table = create(largest)

    table.add(0, 3)
    table.add(largest / 2, 2)
    table.add(largest - 1, 1)
    return `${table.kind}: prefixSum(${largest - 1}) = ${table.prefixSum(largest - 1)}, count(0) = ${table.count(0)}.`
  })
  const [prefixReads, pointWrites] = plots(largest)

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
  inputs: [largestInput],
  build: (values?: DemoValues) => run(false, readRange(largestInput, values)),
  choices: [
    { label: 'Prefix-sum growth', build: () => run(false, readRange(largestInput)) },
    { label: 'Point-update growth', build: () => run(true, readRange(largestInput)) },
  ],
}

import { snapshotSet } from 'knotkit/snapshot-set'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, RangeInput } from '../../scripts/demos/types'

const checkpointCount = 12
const sizeInput: RangeInput = {
  kind: 'range',
  id: 'size',
  label: 'Set size',
  min: 32,
  max: 1024,
  step: 1,
  value: 128,
  scale: 'power-of-two',
}

function replay(initialSize: number, exchanged: number) {
  const current = new Set(Array.from({ length: initialSize }, (_, index) => index))
  const historical = snapshotSet(current)
  const original = historical.createSnapshot()

  let next = initialSize
  let toggles = 0
  let copied = 0

  for (let checkpoint = 0; checkpoint < checkpointCount; checkpoint += 1) {
    const leaving = [...current].slice(0, exchanged)

    for (const value of leaving) {
      toggles += Number(historical.delete(value))
      current.delete(value)
      toggles += Number(historical.add(next))
      current.add(next)
      next += 1
    }

    historical.createSnapshot()
    copied += current.size
  }

  return { historical, original, toggles, copied }
}

function run(values?: DemoValues): DemoResult {
  const initialSize = readRange(sizeInput, values)
  const exchanges: number[] = []

  for (let exchanged = 1; exchanged <= initialSize; exchanged *= 2) {
    exchanges.push(exchanged)
  }

  const perCheckpoint = exchanges.map((exchanged) => replay(initialSize, exchanged).toggles / checkpointCount)
  const crossover = exchanges.find((_, index) => perCheckpoint[index] >= initialSize) ?? initialSize
  const { historical, original, toggles, copied } = replay(initialSize, 1)

  return {
    summary: [
      `Original checkpoint has key 0: ${historical.hasAt(original, 0)}. Current set has key 0: ${historical.has(0)}.`,
      `After ${checkpointCount} checkpoints, full copies write ${copied} memberships. The version chain records ${toggles} membership changes.`,
      'The work model counts membership history after initialization.',
    ],
    figures: [
      {
        id: 'snapshot-work',
        plots: [
          {
            title: `A version chain writes ${perCheckpoint[0]} records per exchange: ${initialSize / perCheckpoint[0]}× under a copy at 1, equal at ${crossover}`,
            xLabel: 'Members exchanged between checkpoints',
            yLabel: 'Membership records written per checkpoint',
            xScale: 'log',
            yScale: 'log',
            series: [{ label: 'Version chain', x: exchanges, y: perCheckpoint }],
            references: [
              { axis: 'y', value: initialSize, label: `Full copy: ${initialSize} records, whatever changed` },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Membership before and after a checkpoint',
  context:
    'A snapshot set records changes so you can read older versions without copying the whole set at each checkpoint.',
  inputs: [sizeInput],
  build: run,
}

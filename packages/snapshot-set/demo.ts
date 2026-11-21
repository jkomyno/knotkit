import { snapshotSet } from 'knotkit/snapshot-set'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function replay(): DemoResult {
  const initialSize = 128
  const current = new Set(Array.from({ length: initialSize }, (_, index) => index))
  const historical = snapshotSet(current)
  const original = historical.createSnapshot()
  const checkpoints: number[] = []
  const copiedMemberships: number[] = []
  const changes: number[] = []
  let copied = 0

  for (let checkpoint = 1; checkpoint <= 12; checkpoint += 1) {
    const replacement = initialSize + checkpoint - 1
    historical.delete(checkpoint - 1)
    historical.add(replacement)
    historical.createSnapshot()
    current.delete(checkpoint - 1)
    current.add(replacement)
    copied += new Set(current).size
    checkpoints.push(checkpoint)
    copiedMemberships.push(copied)
    changes.push(2 * checkpoint)
  }

  return {
    summary: [
      `Original checkpoint has key 0: ${historical.hasAt(original, 0)}. Current set has key 0: ${historical.has(0)}.`,
      `After 12 checkpoints, full copies write ${copied} memberships. The version chain records 24 membership changes.`,
      'The work model counts membership history after initialization.',
    ],
    figures: [
      {
        id: 'snapshot-work',
        plots: [
          {
            title: 'Checkpoint work when two memberships change',
            xLabel: 'Checkpoints after initialization',
            yLabel: 'Membership records written (count)',
            yScale: 'log',
            series: [
              { label: 'Full Set copies', x: checkpoints, y: copiedMemberships },
              { label: 'Version-chain changes', x: checkpoints, y: changes },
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
  build: replay,
}

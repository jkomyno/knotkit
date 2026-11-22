import assert from 'node:assert/strict'
import type { Demo, DemoResult } from '../../scripts/demos/types'
import { fullSweepLiveness, prepareControlFlow, worklistLiveness } from './src'
import { prefixedLoop, prefixLengths } from './__tests__/support/fixtures'

function build(): DemoResult {
  const rows = prefixLengths.map((length) => {
    const flow = prepareControlFlow(prefixedLoop(length))
    const sweep = fullSweepLiveness(flow)
    const worklist = worklistLiveness(flow)
    for (let block = 0; block < flow.graph.vertexCount; block++) {
      assert(sweep.liveIn[block].equals(worklist.liveIn[block]), 'Entry sets differ at block ' + block)
      assert(sweep.liveOut[block].equals(worklist.liveOut[block]), 'Exit sets differ at block ' + block)
    }
    return {
      headerIn: [...worklist.liveIn[length + 1]],
      blocks: flow.graph.vertexCount,
      sweep: sweep.evaluations,
      worklist: worklist.evaluations,
    }
  })
  const last = rows[rows.length - 1]
  const x = rows.map((row) => row.blocks)
  return {
    summary: [
      `At ${last.blocks} blocks, full sweeps evaluate ${last.sweep} blocks and the predecessor worklist evaluates ${last.worklist}, saving ${last.sweep - last.worklist} evaluations.`,
      `Both schedules agree on every entry and exit set. Variables ${last.headerIn.join(', ')} are live on entry to the loop header.`,
      'Both start with empty live sets and visit higher block IDs first. Only the worklist limits later visits to affected predecessors.',
    ],
    figures: [
      {
        id: 'block-evaluations',
        plots: [
          {
            title: 'Finding live variables around a loop',
            xLabel: 'Control-flow blocks',
            yLabel: 'Block evaluations',
            series: [
              { label: 'Full sweep', x, y: rows.map((r) => r.sweep) },
              { label: 'Predecessor worklist', x, y: rows.map((r) => r.worklist) },
            ],
          },
        ],
      },
    ],
  }
}
export const demo: Demo = {
  title: 'Live variables before and after a loop',
  context:
    'A chain of blocks leads to a loop. The header can run the body or return. The body can make variables live on the next iteration.',
  build,
}

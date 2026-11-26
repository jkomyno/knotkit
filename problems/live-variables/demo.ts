import assert from 'node:assert/strict'
import type { Demo, DemoResult } from '../../scripts/demos/types'
import { fullSweepLiveness, prepareControlFlow, worklistLiveness } from './src'
import { prefixedLoop, prefixLengths } from './__tests__/support/fixtures'

function perBlock(value: number): string {
  return String(Number(value.toFixed(2)))
}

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
  const sweepPerBlock = rows.map((row) => row.sweep / row.blocks)
  const worklistPerBlock = rows.map((row) => row.worklist / row.blocks)
  const top = Math.ceil(Math.max(...sweepPerBlock, ...worklistPerBlock))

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
            title: `Full sweeps evaluate each block ${perBlock(last.sweep / last.blocks)} times; the worklist ${perBlock(last.worklist / last.blocks)} times`,
            xLabel: 'Control-flow blocks (log scale)',
            yLabel: 'Evaluations per block',
            xScale: 'log',
            yLimits: [0, top + 0.15],
            yTicks: Array.from({ length: top + 1 }, (_, value) => ({ value, label: String(value) })),
            series: [
              { label: 'Full sweep', x, y: sweepPerBlock },
              { label: 'Predecessor worklist', x, y: worklistPerBlock },
            ],
            notes: [
              {
                x: x[2],
                y: sweepPerBlock[2],
                text: 'two passes to converge, a third to confirm',
                placement: 'below',
              },
              {
                x: last.blocks,
                y: last.worklist / last.blocks,
                text: `${last.worklist} evaluations for ${last.blocks} blocks`,
                placement: 'above',
              },
              {
                x: rows[2].blocks,
                y: rows[2].worklist / rows[2].blocks,
                text: `${rows[2].worklist} for ${rows[2].blocks}: the body and header run twice`,
                placement: 'above',
              },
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

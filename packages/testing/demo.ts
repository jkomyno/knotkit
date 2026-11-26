import { uniformInt } from 'knotkit/prng'
import { scriptedRandomSource } from 'knotkit/testing'
import type { Demo } from '../../scripts/demos/types'

const REJECTED_DRAW = 0xffff_ffff
const ACCEPTED_DRAW = 7

function rollAfter(rejections: number): { readonly face: number; readonly draws: number } {
  const scripted = scriptedRandomSource([...Array.from({ length: rejections }, () => REJECTED_DRAW), ACCEPTED_DRAW])
  const face = uniformInt(scripted.source, 6) + 1

  return { face, draws: scripted.drawsConsumed() }
}

export const demo: Demo = {
  title: 'Test random paths without searching for a seed',
  context: 'Script a source sequence so a rejection path consumes a known number of draws.',
  build: () => {
    const rejections = [0, 1, 2, 3, 4]
    const rolls = rejections.map(rollAfter)
    const faces = new Set(rolls.map(({ face }) => face))
    const [ordinary, rejected] = rolls

    return {
      summary: [
        `Accept on first draw: die face ${ordinary.face}, ${ordinary.draws} source draw.`,
        `Reject the largest 32-bit draw first: die face ${rejected.face}, ${rejected.draws} source draws.`,
        'Assert the result and the draw count to catch a broken rejection path.',
      ],
      figures: [
        {
          id: 'scripted-rejection',
          plots: [
            {
              title:
                faces.size === 1
                  ? `Each scripted rejection costs one more draw; the face stays ${ordinary.face}`
                  : 'Each scripted rejection costs one more draw',
              xLabel: 'Rejected draws scripted before the accepted draw',
              yLabel: 'Source draws consumed by one die roll',
              xTicks: rejections.map((value) => ({ value, label: String(value) })),
              yTicks: rolls.map(({ draws }) => ({ value: draws, label: String(draws) })),
              notes: rolls.map(({ face, draws }, index) => ({
                x: rejections[index],
                y: draws,
                text: `face ${face}`,
                placement: 'above',
              })),
              series: [{ label: 'Observed draws', x: rejections, y: rolls.map(({ draws }) => draws) }],
            },
          ],
        },
      ],
    }
  },
}

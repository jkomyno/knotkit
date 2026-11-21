import { uniformInt } from 'knotkit/prng'
import { scriptedRandomSource } from 'knotkit/testing'
import type { Demo } from '../../scripts/demos/types'

export const demo: Demo = {
  title: 'Test random paths without searching for a seed',
  context: 'Script a source sequence so a rejection path consumes a known number of draws.',
  build: () => {
    const ordinary = scriptedRandomSource([7])
    const rejected = scriptedRandomSource([0xffff_ffff, 7])
    const ordinaryFace = uniformInt(ordinary.source, 6) + 1
    const rejectionFace = uniformInt(rejected.source, 6) + 1
    const counts = [ordinary.drawsConsumed(), rejected.drawsConsumed()]
    return {
      summary: [
        `Accept on first draw: die face ${ordinaryFace}, ${counts[0]} source draw.`,
        `Reject the largest 32-bit draw first: die face ${rejectionFace}, ${counts[1]} source draws.`,
        'Assert the result and the draw count to catch a broken rejection path.',
      ],
      figures: [
        {
          id: 'scripted-rejection',
          plots: [
            {
              title: 'Script a rejection, then check both draws',
              xLabel: 'Injected source sequence',
              yLabel: 'Source draws consumed',
              xTicks: [
                { value: 0, label: 'Accept first' },
                { value: 1, label: 'Reject first' },
              ],
              series: [{ label: 'Observed draws', x: [0, 1], y: counts, kind: 'bar' }],
            },
          ],
        },
      ],
    }
  },
}

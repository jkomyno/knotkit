import { Probability } from 'knotkit/distribution'
import { isInvalidInputError, isParseError } from 'knotkit/errors'
import { uniformInt } from 'knotkit/prng'
import { deserializeSnapshotSet } from 'knotkit/snapshot-set/wire'
import { stringCodec } from 'knotkit/wire'
import type { Demo } from '../../scripts/demos/types'

export const demo: Demo = {
  title: 'Branch on structured errors',
  context: 'Knotkit errors carry a category and a code, so callers can handle failures by their cause.',
  build: () => {
    const cases = [
      () => Probability.make(-0.5),
      () => uniformInt(() => 0, 0),
      () => deserializeSnapshotSet(new Uint8Array(), { codec: stringCodec }),
    ]
    const counts = [0, 0]
    const observed: string[] = []
    for (const run of cases) {
      try {
        run()
      } catch (error) {
        if (isInvalidInputError(error)) {
          counts[0] += 1
        } else if (isParseError(error)) {
          counts[1] += 1
        } else {
          throw error
        }
        observed.push(`${error.moduleName} / ${error.code}`)
      }
    }
    return {
      summary: ['Classified three deliberately bad inputs by category and code.', ...observed],
      figures: [
        {
          id: 'failure-categories',
          plots: [
            {
              title: 'Public guards distinguish input and parse failures',
              xLabel: 'Failure category',
              yLabel: 'Fixture cases',
              xTicks: [
                { value: 0, label: 'Invalid input' },
                { value: 1, label: 'Parse error' },
              ],
              series: [{ label: 'Observed failures', x: [0, 1], y: counts, kind: 'bar' }],
            },
          ],
        },
      ],
    }
  },
}

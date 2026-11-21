import type { Demo } from '../../scripts/demos/types'
import { type MinimumScan, POSITION_DEQUE_PRESETS, WindowWidth, monotonicDequeMinima, rescanMinima } from './src'

function countComparisons(scan: MinimumScan, input: readonly number[], width: number): number {
  let count = 0
  scan(
    input,
    WindowWidth.make(width),
    (left, right) => {
      count += 1
      return left - right
    },
    () => {},
  )
  return count
}

export const demo: Demo = {
  title: 'Sliding-window minimum',
  context: 'A monotonic deque keeps possible minima in order as items enter and leave a moving window.',
  build: () => {
    const input = Array.from({ length: 4096 }, (_, index) => index)
    const widths = [2, 4, 8, 16, 32, 64, 128, 256, 512]
    const deque = monotonicDequeMinima(POSITION_DEQUE_PRESETS.array)
    const rescans = widths.map((width) => countComparisons(rescanMinima, input, width))
    const dequeCounts = widths.map((width) => countComparisons(deque, input, width))

    return {
      summary: [
        'The minimum expires at every step on this increasing sequence.',
        `At width 512: ${rescans.at(-1)} rescan comparisons and ${dequeCounts.at(-1)} deque comparisons.`,
        'The deque uses bounded candidate storage to avoid rescanning a whole window.',
      ],
      figures: [
        {
          id: 'minimum-comparisons',
          plots: [
            {
              title: 'When every window minimum expires',
              xLabel: 'Window width (items)',
              yLabel: 'Comparator calls',
              xScale: 'log',
              yScale: 'log',
              series: [
                { label: 'Rescan on expiry', x: widths, y: rescans },
                { label: 'Monotonic deque', x: widths, y: dequeCounts },
              ],
            },
          ],
        },
      ],
    }
  },
}

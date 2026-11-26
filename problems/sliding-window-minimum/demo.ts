import { splitmix32 } from 'knotkit/prng'
import type { Demo, Plot } from '../../scripts/demos/types'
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

const grouped = new Intl.NumberFormat('en-US')

function ratio(rescans: readonly number[], dequeCounts: readonly number[]): string {
  const value = rescans[rescans.length - 1] / dequeCounts[dequeCounts.length - 1]

  return value.toFixed(value >= 10 ? 0 : 1)
}

export const demo: Demo = {
  title: 'Sliding-window minimum',
  context: 'A monotonic deque keeps possible minima in order as items enter and leave a moving window.',
  build: () => {
    const length = 4096
    const increasing = Array.from({ length }, (_, index) => index)
    const random = splitmix32(7)
    const shuffled = Array.from({ length }, () => random())
    const widths = [2, 4, 8, 16, 32, 64, 128, 256, 512]
    const deque = monotonicDequeMinima(POSITION_DEQUE_PRESETS.array)
    const inputs = [
      { name: 'Increasing', values: increasing },
      { name: 'Seeded random', values: shuffled },
    ].map(({ name, values }) => ({
      name,
      rescans: widths.map((width) => countComparisons(rescanMinima, values, width)),
      dequeCounts: widths.map((width) => countComparisons(deque, values, width)),
    }))
    const [worst, typical] = inputs
    const all = inputs.flatMap(({ rescans, dequeCounts }) => [...rescans, ...dequeCounts])
    const yLimits = [Math.min(...all) / 1.4, Math.max(...all) * 1.4] as const
    const plot = ({ name, rescans, dequeCounts }: (typeof inputs)[number], title: string): Plot => ({
      title,
      xLabel: `Window width (items), ${grouped.format(length)} ${name.toLowerCase()} values`,
      yLabel: 'Comparator calls',
      xScale: 'log',
      yScale: 'log',
      yLimits,
      xTicks: widths.map((value) => ({ value, label: String(value) })),
      yTicks: [length, 10_000, 100_000, 1_000_000, Math.max(...all)].map((value) => ({
        value,
        label:
          value === length
            ? `n = ${grouped.format(length)}`
            : value >= 1_000_000
              ? `${(value / 1_000_000).toFixed(value === 1_000_000 ? 0 : 2)}M`
              : `${value / 1000}k`,
      })),
      references: [{ axis: 'y', value: length }],
      series: [
        { label: 'Rescan on expiry', x: widths, y: rescans, colorIndex: 1 },
        { label: 'Monotonic deque', x: widths, y: dequeCounts, colorIndex: 0 },
      ],
    })

    return {
      summary: [
        'The minimum expires at every step on this increasing sequence.',
        `At width 512: ${worst.rescans.at(-1)} rescan comparisons and ${worst.dequeCounts.at(-1)} deque comparisons.`,
        `On seeded random input at width 512: ${typical.rescans.at(-1)} rescan comparisons and ${typical.dequeCounts.at(-1)} deque comparisons.`,
        'The deque uses bounded candidate storage to avoid rescanning a whole window.',
      ],
      figures: [
        {
          id: 'minimum-comparisons',
          plots: [
            plot(
              worst,
              `Increasing input: rescan costs ${ratio(worst.rescans, worst.dequeCounts)}× the deque at width 512`,
            ),
            plot(
              typical,
              `Random input: rescan costs ${ratio(typical.rescans, typical.dequeCounts)}× the deque at width 512`,
            ),
          ],
        },
      ],
    }
  },
}

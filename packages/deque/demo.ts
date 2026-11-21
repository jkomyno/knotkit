import { __DEQUE_LAYOUTS } from 'knotkit/deque'
import type { Demo, DemoResult } from '../../scripts/demos/types'

const readings = [12, 14, 13, 12, 15, 28, 14, 12, 16, 12, 15, 13, 12, 15, 22, 13, 14, 12, 15, 13]
const samples = readings.map((_, index) => index + 1)

function rollingMeans(capacity: number): DemoResult {
  const window = __DEQUE_LAYOUTS['float64-array']({ capacity })
  let sum = 0
  const averages = readings.map((value) => {
    sum += value - (window.pushBack(value) ?? 0)
    return sum / window.size
  })
  const array = __DEQUE_LAYOUTS.array({ capacity, items: readings.slice(-capacity) })

  return {
    summary: [
      `Mean over the last ${capacity} readings: ${averages.at(-1)?.toFixed(2)}.`,
      `Both layouts retain the last ${capacity} values: ${[...array].join(', ')}.`,
      'Each push returns the outgoing value once the window is full.',
    ],
    figures: [
      {
        id: 'rolling-mean',
        plots: [
          {
            title: `A rolling mean over ${capacity} readings`,
            xLabel: 'Reading number',
            yLabel: 'Latency (ms)',
            series: [
              { label: 'Input', x: samples, y: readings },
              { label: 'Rolling mean', x: samples, y: averages },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'A moving average with a bounded deque',
  context: 'A bounded deque returns the oldest reading when full, so a rolling mean can subtract it.',
  build: () => rollingMeans(5),
  choices: [
    { label: 'Five-reading window', build: () => rollingMeans(5) },
    { label: 'Ten-reading window', build: () => rollingMeans(10) },
  ],
}

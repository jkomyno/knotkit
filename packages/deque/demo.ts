import { __DEQUE_LAYOUTS } from 'knotkit/deque'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, RangeInput } from '../../scripts/demos/types'

const readings = [12, 14, 13, 12, 15, 28, 14, 12, 16, 12, 15, 13, 12, 15, 22, 13, 14, 12, 15, 13]
const samples = readings.map((_, index) => index + 1)
const windowInput: RangeInput = {
  kind: 'range',
  id: 'window',
  label: 'Window (readings)',
  min: 2,
  max: 15,
  step: 1,
  value: 5,
}

function rollingMeans(capacity: number): DemoResult {
  const window = __DEQUE_LAYOUTS['float64-array']({ capacity })

  let sum = 0
  const averages = readings.map((value) => {
    sum += value - (window.pushBack(value) ?? 0)
    return sum / window.size
  })
  const array = __DEQUE_LAYOUTS.array({ capacity, items: readings.slice(-capacity) })
  const spike = readings.indexOf(Math.max(...readings))
  const peakMean = Math.max(...averages)
  const leaves = spike + capacity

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
            title: `A ${capacity}-reading mean flattens the ${readings[spike]} ms spike to at most ${peakMean.toFixed(1)} ms`,
            xLabel: 'Reading number',
            yLabel: 'Latency (ms)',
            series: [
              { label: 'Readings', x: samples, y: readings, colorIndex: 5 },
              { label: 'Rolling mean', x: samples, y: averages, colorIndex: 0 },
            ],
            bands: [
              {
                label: `${readings[spike]} ms in the window`,
                x: [samples[spike], samples[Math.min(leaves, samples.length) - 1]],
                lower: [Math.min(...readings), Math.min(...readings)],
                upper: [readings[spike], readings[spike]],
                colorIndex: 4,
              },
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
  inputs: [windowInput],
  build: (values) => rollingMeans(readRange(windowInput, values)),
  choices: [
    { label: 'Five-reading window', build: () => rollingMeans(5) },
    { label: 'Ten-reading window', build: () => rollingMeans(10) },
  ],
}

import type { Demo, DemoResult } from '../../scripts/demos/types'
import { POSITION_MAP_PRESETS, WindowWidth, orderedMapMedians, sortWindowMedians, sortedArrayMedians } from './src'

const samples = [17, 18, 20, 19, 71, 19, 18, 17, 19, 20, 20, 21, 22, 22, 19, 20]
const orderedMap = orderedMapMedians(POSITION_MAP_PRESETS['indexed-skip-list'])

function showWindow(width: number): DemoResult {
  const window = WindowWidth.make(width)
  const sorted: number[] = []
  const indexed: number[] = []
  const reference: number[] = []
  sortedArrayMedians(samples, window, (value) => sorted.push(value))
  orderedMap(samples, window, (value) => indexed.push(value))
  sortWindowMedians(samples, window, (value) => reference.push(value))
  const agreement = reference.filter((value, index) => value === indexed[index] && value === sorted[index]).length

  return {
    summary: [
      `Lower medians with window width ${width} on a synthetic stream with one spike.`,
      `Sort per window, sorted array and indexed skip list agree on ${agreement}/${reference.length} windows.`,
      `The input peaks at ${Math.max(...samples)} and the rolling median peaks at ${Math.max(...indexed)}.`,
    ],
    figures: [
      {
        id: 'rolling-median',
        plots: [
          {
            title: `Rolling median, width ${width}`,
            xLabel: 'Sample position (window end)',
            yLabel: 'Value',
            series: [
              { label: 'Input', x: samples.map((_, index) => index), y: samples },
              {
                label: 'Lower median',
                kind: 'step',
                x: indexed.map((_, index) => index + width - 1),
                y: indexed,
              },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Sliding-window median',
  context: 'A rolling median tracks the middle value of recent samples and smooths out isolated spikes.',
  build: () => showWindow(5),
  choices: [5, 3, 9].map((width) => ({ label: `Window width ${width}`, build: () => showWindow(width) })),
}

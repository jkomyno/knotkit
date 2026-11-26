import type { Demo, DemoResult, Plot } from '../../scripts/demos/types'
import { POSITION_MAP_PRESETS, WindowWidth, orderedMapMedians, sortWindowMedians, sortedArrayMedians } from './src'

const samples = [17, 18, 20, 19, 71, 19, 18, 17, 19, 20, 20, 21, 22, 22, 19, 20]
const orderedMap = orderedMapMedians(POSITION_MAP_PRESETS['indexed-skip-list'])
const spike = samples.indexOf(Math.max(...samples))
const calm = samples.filter((_, index) => index !== spike)
const yLimits = [Math.min(...calm) - 1, Math.max(...calm) + 1] as const

function medians(width: number): { readonly indexed: number[]; readonly agreement: number; readonly windows: number } {
  const window = WindowWidth.make(width)
  const sorted: number[] = []
  const indexed: number[] = []
  const reference: number[] = []

  sortedArrayMedians(samples, window, (value) => sorted.push(value))
  orderedMap(samples, window, (value) => indexed.push(value))
  sortWindowMedians(samples, window, (value) => reference.push(value))
  const agreement = reference.filter((value, index) => value === indexed[index] && value === sorted[index]).length

  return { indexed, agreement, windows: reference.length }
}

function panel(width: number, labelled: boolean): Plot {
  const { indexed } = medians(width)

  return {
    title: `Width ${width}: the median peaks at ${Math.max(...indexed)}, not ${samples[spike]}`,
    xLabel: 'Sample position (window end)',
    yLabel: 'Value',
    yLimits,
    yTicks: Array.from({ length: yLimits[1] - yLimits[0] - 1 }, (_, index) => yLimits[0] + 1 + index).map((value) => ({
      value,
      label: String(value),
    })),
    xTicks: [0, 5, 10, 15].map((value) => ({ value, label: String(value) })),
    legend: labelled ? undefined : false,
    notes: labelled
      ? [{ x: spike, y: yLimits[1], text: `input spike ${samples[spike]} (off scale)`, placement: 'right' }]
      : [],
    series: [
      {
        label: 'Lower median',
        kind: 'step',
        x: [...indexed.map((_, index) => index + width - 1), samples.length - 0.5],
        y: [...indexed, indexed[indexed.length - 1]],
        colorIndex: 0,
      },
      {
        label: 'Input',
        kind: 'scatter',
        x: samples.map((_, index) => index).filter((index) => index !== spike),
        y: calm,
        colorIndex: 5,
      },
    ],
  }
}

function summarize(width: number): string[] {
  const { indexed, agreement, windows } = medians(width)

  return [
    `Lower medians with window width ${width} on a synthetic stream with one spike.`,
    `Sort per window, sorted array and indexed skip list agree on ${agreement}/${windows} windows.`,
    `The input peaks at ${samples[spike]} and the rolling median peaks at ${Math.max(...indexed)}.`,
  ]
}

function showWindow(width: number): DemoResult {
  return { summary: summarize(width), figures: [{ id: 'rolling-median', plots: [panel(width, true)] }] }
}

function showWidths(widths: readonly number[]): DemoResult {
  return {
    summary: summarize(widths[1]),
    figures: [{ id: 'rolling-median', plots: widths.map((width, index) => panel(width, index === 0)) }],
  }
}

export const demo: Demo = {
  title: 'Sliding-window median',
  context: 'A rolling median tracks the middle value of recent samples and smooths out isolated spikes.',
  build: () => showWidths([3, 5, 7, 9]),
  choices: [5, 3, 9].map((width) => ({ label: `Window width ${width}`, build: () => showWindow(width) })),
}

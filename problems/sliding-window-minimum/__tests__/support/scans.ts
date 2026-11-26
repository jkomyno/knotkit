import { layoutRows } from 'knotkit/testing'
import {
  type WindowWidth,
  DEQUE_KINDS,
  POSITION_DEQUE_PRESETS,
  type MinimumScan,
  monotonicDequeMinima,
  rescanMinima,
} from 'src'
import { monotonicRingMinima } from 'src/monotonic-ring-minima'

export const scans: ReadonlyArray<readonly [string, MinimumScan]> = [
  ['rescan', rescanMinima],
  ['int32-ring', monotonicRingMinima],
  ...layoutRows(DEQUE_KINDS, POSITION_DEQUE_PRESETS).map(
    ([kind, create]) => [kind, monotonicDequeMinima(create)] as const,
  ),
]

export function collect<T>(
  scan: MinimumScan,
  values: readonly T[],
  width: WindowWidth,
  compare: (a: T, b: T) => number,
): [T, number][] {
  const output: [T, number][] = []

  scan(values, width, compare, (value, position) => output.push([value, position]))
  return output
}

export function referenceMinima(values: readonly number[], width: number): [number, number][] {
  const output: [number, number][] = []

  for (let start = 0; start + width <= values.length; start++) {
    const window = values.slice(start, start + width)
    const value = Math.min(...window)
    const position = start + window.indexOf(value)

    if (position !== output.at(-1)?.[1]) {
      output.push([value, position])
    }
  }

  return output
}

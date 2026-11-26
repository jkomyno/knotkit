import { layoutRows } from 'knotkit/testing'
import {
  type WindowWidth,
  ORDERED_MAP_KINDS,
  POSITION_MAP_PRESETS,
  orderedMapMedians,
  type MedianScan,
  sortedArrayMedians,
  sortWindowMedians,
} from 'src'

export const maintainedScans: ReadonlyArray<readonly [string, MedianScan]> = [
  ['sortedArrayMedians', sortedArrayMedians],
  ...layoutRows(ORDERED_MAP_KINDS, POSITION_MAP_PRESETS).map(
    ([kind, create]) => [kind, orderedMapMedians(create)] as const,
  ),
]

export const scans: typeof maintainedScans = [['sortWindowMedians', sortWindowMedians], ...maintainedScans]

export function collect(scan: MedianScan, values: readonly number[], width: WindowWidth): number[] {
  const medians: number[] = []

  scan(values, width, (value) => medians.push(value))
  return medians
}

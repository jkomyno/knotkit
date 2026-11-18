import { type MedianScan, sortedArrayMedians, sortWindowMedians } from 'src'

export const scans: ReadonlyArray<readonly [string, MedianScan]> = [
  ['sortWindowMedians', sortWindowMedians],
  ['sortedArrayMedians', sortedArrayMedians],
]

export function collect(scan: MedianScan, values: readonly number[], width: number): number[] {
  const medians: number[] = []
  scan(values, width, (value) => medians.push(value))
  return medians
}

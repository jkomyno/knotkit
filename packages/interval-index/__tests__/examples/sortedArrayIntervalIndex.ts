import { sortedArrayIntervalIndex } from 'knotkit/interval-index'

/** A level manifest built once: the tables a compaction of the range [25, 55] must read. */
export default function example(): unknown[] {
  const level = sortedArrayIntervalIndex<number, string>(
    (a, b) => a - b,
    [
      [0, 19, 'sst-a'],
      [20, 39, 'sst-b'],
      [40, 59, 'sst-c'],
      [60, 79, 'sst-d'],
    ],
  )

  return [[...level.overlapping(25, 55)].map((entry) => entry.value), level.get(3)?.start]
}

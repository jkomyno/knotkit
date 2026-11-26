import { numberOrder } from 'knotkit/heap'
import { sortedArrayIntervalIndex } from 'knotkit/interval-index'
import { indexedSkipListOrderedMap } from 'knotkit/ordered-map'
import type { CompactionPolicy, WriteBufferFactory } from './injection'

export const createWriteBuffer: WriteBufferFactory = () => indexedSkipListOrderedMap(numberOrder)
export { mergeSorted } from 'knotkit/sorted-merge'

/** Merge a group of one generation into the next size class. */
export const sizeTieredCompaction: CompactionPolicy = (levels, { fanout }) => {
  const level = levels.findIndex((runs) => runs.length >= fanout)

  return level < 0 ? undefined : { level, count: fanout, mergeDestination: false }
}

/** Batch level-zero flushes, then merge whole runs between geometrically sized levels. */
export const leveledCompaction: CompactionPolicy = (levels, { fanout, flushEntries }) => {
  const level = levels.findIndex((runs, index) =>
    index === 0 ? runs.length >= fanout : (runs[0]?.entries.length ?? 0) > flushEntries * fanout ** index,
  )

  return level < 0 ? undefined : { level, count: levels[level].length, mergeDestination: true }
}

/** Batch L0, then move one oldest file at a time. Deeper files have disjoint closed key ranges. */
export const overlapLeveledCompaction: CompactionPolicy = (levels, { fanout, flushEntries }) => {
  const level = levels.findIndex((runs, index) =>
    index === 0
      ? runs.length >= fanout
      : runs.reduce((size, run) => size + run.entries.length, 0) > flushEntries * fanout ** index,
  )

  if (level < 0) {
    return undefined
  }

  const count = level === 0 ? fanout : 1
  const source = levels[level].slice(0, count)
  const firstKey = source.reduce((key, run) => Math.min(key, run.entries[0][0]), Infinity)
  const lastKey = source.reduce((key, run) => Math.max(key, run.entries[run.entries.length - 1][0]), -Infinity)
  const fences = sortedArrayIntervalIndex(
    numberOrder,
    (levels[level + 1] ?? []).map((run) => [run.entries[0][0], run.entries[run.entries.length - 1][0], run] as const),
  )
  const overlapping = new Set(Array.from(fences.overlapping(firstKey, lastKey), (entry) => entry.value))

  return { level, count, overlapping, fileEntries: flushEntries }
}

export const COMPACTION_KINDS: readonly ['size-tiered', 'leveled', 'overlap-leveled'] = Object.freeze([
  'size-tiered',
  'leveled',
  'overlap-leveled',
])
export type CompactionKind = (typeof COMPACTION_KINDS)[number]
export const COMPACTION_PRESETS: Readonly<Record<CompactionKind, CompactionPolicy>> = Object.freeze({
  'size-tiered': sizeTieredCompaction,
  leveled: leveledCompaction,
  'overlap-leveled': overlapLeveledCompaction,
})

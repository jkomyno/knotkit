import { numberOrder } from 'knotkit/heap'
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

export const COMPACTION_KINDS: readonly ['size-tiered', 'leveled'] = Object.freeze(['size-tiered', 'leveled'])
export type CompactionKind = (typeof COMPACTION_KINDS)[number]
export const COMPACTION_PRESETS: Readonly<Record<CompactionKind, CompactionPolicy>> = Object.freeze({
  'size-tiered': sizeTieredCompaction,
  leveled: leveledCompaction,
})

import type { OrderedMap } from 'knotkit/ordered-map'
import type { RunEntry, SortedRun } from './sorted-run'

export interface CompactionGeometry {
  readonly flushEntries: number
  readonly fanout: number
}

interface CompactionSource {
  readonly level: number
  /** Number of oldest runs to consume at the source level. */
  readonly count: number
}

export type Compaction = CompactionSource &
  (
    | { readonly mergeDestination: boolean }
    | { readonly overlapping: ReadonlySet<SortedRun>; readonly fileEntries: number }
  )

export type CompactionPolicy = (
  levels: readonly (readonly SortedRun[])[],
  geometry: CompactionGeometry,
) => Compaction | undefined

export type WriteBufferFactory = () => Pick<OrderedMap<number, RunEntry[1]>, 'size' | 'get' | 'set' | 'entries'>

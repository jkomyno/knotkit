import { splitmix32 } from 'knotkit/prng'
import workloads from '../fixtures/workloads.json' with { type: 'json' }
import { type CompactionStore, compactionStore } from './compaction-store'
import type { CompactionGeometry, CompactionPolicy } from './injection'
import { type RunEntry, recordBytes } from './sorted-run'

export interface TraceBatch {
  readonly updates: readonly RunEntry[]
  readonly points: readonly number[]
  readonly ranges: readonly (readonly [start: number, end: number])[]
}

export const TRACE_SEED: number = workloads.seed
export const FLUSH_ENTRIES: number = workloads.flushEntries
export const FANOUTS: readonly number[] = Object.freeze(workloads.fanouts)
export type TraceShape = 'insert-only' | 'update-heavy'

/** Generate 97 flushes. Even-numbered keys leave interleaved gaps for unsuccessful reads. */
export function compactionTrace(shape: TraceShape, seed: number = TRACE_SEED): readonly TraceBatch[] {
  const random = splitmix32(seed)
  const keyCount = shape === 'insert-only' ? 8192 : 1024

  return Array.from({ length: workloads.batchCount }, (_batch, batch) => {
    const updates = Array.from({ length: FLUSH_ENTRIES }, (_, offset): RunEntry => {
      if (shape === 'insert-only') {
        // Odd multiplication permutes the power-of-two domain. This gives distinct keys with overlapping runs.
        return [(((batch * FLUSH_ENTRIES + offset) * 4051) % keyCount) * 2, 1]
      }

      const key = Math.floor(random() * (random() < 0.8 ? 128 : keyCount)) * 2

      return [key, random() < 0.2 ? null : batch * FLUSH_ENTRIES + offset]
    })
    const points = Array.from({ length: 16 }, (_, index) =>
      index < 8 ? updates[Math.floor(random() * updates.length)][0] : Math.floor(random() * keyCount) * 2 + 1,
    )
    const ranges = Array.from({ length: 4 }, (): readonly [number, number] => {
      const start = Math.floor(random() * (shape === 'update-heavy' ? 128 : keyCount)) * 2

      return [start, start + 32]
    })

    return { updates, points, ranges }
  })
}

export interface TraceStats {
  readonly inputBytes: number
  readonly flushedBytes: number
  readonly compactedBytes: number
  readonly pointQueries: number
  readonly pointRunProbes: number
  readonly rangeQueries: number
  readonly rangeRunProbes: number
  readonly storedBytes: number
}

export interface TraceResult {
  readonly stats: TraceStats
  readonly points: readonly (number | undefined)[]
  readonly ranges: readonly (readonly RunEntry[])[]
}

/** Replay a batch of writes, then drain every eligible compaction before querying. */
export function flushBatch(
  store: CompactionStore,
  updates: readonly RunEntry[],
): Pick<TraceStats, 'inputBytes' | 'flushedBytes' | 'compactedBytes'> {
  let inputBytes = 0
  let compactedBytes = 0

  for (const [key, value] of updates) {
    inputBytes += recordBytes(value)

    if (value === null) {
      store.delete(key)
    } else {
      store.set(key, value)
    }
  }

  const flushedBytes = store.flush()

  for (let written = store.compact(); written > 0; written = store.compact()) {
    compactedBytes += written
  }

  return { inputBytes, flushedBytes, compactedBytes }
}

/** Flush each batch, drain eligible work, then issue reads. Counters accumulate across batches. */
export function replayTrace(
  policy: CompactionPolicy,
  geometry: CompactionGeometry,
  trace: readonly TraceBatch[],
): TraceResult {
  const store = compactionStore(policy, geometry)
  const points: (number | undefined)[] = []
  const ranges: (readonly RunEntry[])[] = []

  let inputBytes = 0
  let flushedBytes = 0
  let compactedBytes = 0
  let pointRunProbes = 0
  let rangeRunProbes = 0

  for (const batch of trace) {
    const work = flushBatch(store, batch.updates)

    inputBytes += work.inputBytes
    flushedBytes += work.flushedBytes
    compactedBytes += work.compactedBytes

    for (const key of batch.points) {
      const read = store.get(key)

      points.push(read.value)
      pointRunProbes += read.runProbes
    }

    for (const [start, end] of batch.ranges) {
      const read = store.scan(start, end)

      ranges.push(read.entries)
      rangeRunProbes += read.runProbes
    }
  }

  return {
    stats: {
      inputBytes,
      flushedBytes,
      compactedBytes,
      pointQueries: points.length,
      pointRunProbes,
      rangeQueries: ranges.length,
      rangeRunProbes,
      storedBytes: store.snapshot().storedBytes,
    },
    points,
    ranges,
  }
}

import { LsmCompactionInvalidInputError } from './errors'
import { createWriteBuffer } from './injectables'
import type { CompactionGeometry, CompactionPolicy } from './injection'
import { type RunEntry, type SortedRun, entriesInRun, mergeEntries, sortedRun } from './sorted-run'

type VisibleEntry = readonly [key: number, value: number]

export interface CompactionStore {
  readonly set: (key: number, value: number) => void
  readonly delete: (key: number) => void
  /** Read a visible value and count the immutable runs searched. */
  readonly get: (key: number) => { readonly value: number | undefined; readonly runProbes: number }
  /** Read the visible entries in a half-open range and count the immutable runs searched. */
  readonly scan: (
    start: number,
    end: number,
  ) => { readonly entries: readonly VisibleEntry[]; readonly runProbes: number }
  /** Freeze the write buffer into a run and return the bytes written. */
  readonly flush: () => number
  /** Execute one eligible compaction and return the bytes written, or zero if idle. */
  readonly compact: () => number
  /** Read the size of each run from oldest to newest within its level. */
  readonly snapshot: () => {
    readonly levelKeyRanges: readonly (readonly (readonly [number, number])[])[]
    readonly levelRunSizes: readonly (readonly number[])[]
    readonly storedBytes: number
    readonly filterBytes: number
  }
}

/**
 * Create an in-memory ordered store for finite uint32 keys and values. Writes are visible immediately.
 * Flush and compaction are controlled by the caller. The geometry and policy are fixed for the store's lifetime.
 * @throws {LsmCompactionInvalidInputError} With INVALID_GEOMETRY for a nonpositive flush size or fanout below two,
 * or if either is not a safe integer.
 */
export function compactionStore(
  policy: CompactionPolicy,
  geometry: CompactionGeometry,
  buildRun: typeof sortedRun = sortedRun,
): CompactionStore {
  const { fanout, flushEntries } = geometry

  if (!Number.isSafeInteger(fanout) || fanout < 2 || !Number.isSafeInteger(flushEntries) || flushEntries < 1) {
    throw new LsmCompactionInvalidInputError(
      'INVALID_GEOMETRY',
      'flush size must be positive and fanout at least two, both safe integers',
    )
  }

  const options = { fanout, flushEntries }

  let buffer = createWriteBuffer()
  const levels: SortedRun[][] = [[]]

  // Compaction always moves the oldest source runs into the next, older level.
  function* newestRuns(): Generator<SortedRun> {
    for (const runs of levels) {
      for (let index = runs.length - 1; index >= 0; index--) {
        yield runs[index]
      }
    }
  }

  function get(key: number): ReturnType<CompactionStore['get']> {
    const value = buffer.get(key)

    if (value !== undefined) {
      return { value: value ?? undefined, runProbes: 0 }
    }

    let runProbes = 0

    for (const run of newestRuns()) {
      if (key < run.entries[0][0] || key > run.entries[run.entries.length - 1][0]) {
        continue
      }

      runProbes++
      const entry = run.lookup(key)

      if (entry !== undefined) {
        return { value: entry ?? undefined, runProbes }
      }
    }

    return { value: undefined, runProbes }
  }

  function scan(start: number, end: number): ReturnType<CompactionStore['scan']> {
    if (start >= end) {
      return { entries: [], runProbes: 0 }
    }

    const ranges: Iterable<RunEntry>[] = [buffer.entries(start, end)]

    for (const run of newestRuns()) {
      if (run.entries[0][0] < end && run.entries[run.entries.length - 1][0] >= start) {
        ranges.push(entriesInRun(run, start, end))
      }
    }

    const entries: VisibleEntry[] = []

    for (const [key, value] of mergeEntries(ranges)) {
      if (value !== null) {
        entries.push([key, value])
      }
    }

    return { entries, runProbes: ranges.length - 1 }
  }

  function flush(): number {
    if (buffer.size === 0) {
      return 0
    }

    const run = buildRun(buffer.entries())

    levels[0].push(run)
    buffer = createWriteBuffer()
    return run.bytes
  }

  function compact(): number {
    const work = policy(levels, options)

    if (work === undefined) {
      return 0
    }

    const { level, count } = work
    const source = levels[level]
    const older = levels[level + 1] ?? []
    const selected = source.slice(0, count).toReversed()
    const retained: SortedRun[] = []

    for (let index = older.length - 1; index >= 0; index--) {
      const run = older[index]

      if ('overlapping' in work ? work.overlapping.has(run) : work.mergeDestination) {
        selected.push(run)
      } else {
        retained.push(run)
      }
    }

    const entries = mergeEntries(selected.map((run) => run.entries))
    const outputs = 'overlapping' in work ? splitFiles(entries, work.fileEntries, buildRun) : [buildRun(entries)]

    source.splice(0, count)
    levels[level + 1] = retained.toReversed().concat(outputs)
    return outputs.reduce((bytes, run) => bytes + run.bytes, 0)
  }

  function snapshot(): ReturnType<CompactionStore['snapshot']> {
    return {
      levelKeyRanges: levels.map((runs) => runs.map(({ entries }) => [entries[0][0], entries[entries.length - 1][0]])),
      levelRunSizes: levels.map((runs) => runs.map((run) => run.entries.length)),
      filterBytes: levels.reduce((bytes, runs) => runs.reduce((sum, run) => sum + run.filterBytes, bytes), 0),
      storedBytes: levels.reduce((total, runs) => total + runs.reduce((bytes, run) => bytes + run.bytes, 0), 0),
    }
  }

  return {
    set: (key, value) => buffer.set(key, value),
    delete: (key) => buffer.set(key, null),
    get,
    scan,
    flush,
    compact,
    snapshot,
  }
}

function splitFiles(source: Iterable<RunEntry>, fileEntries: number, buildRun: typeof sortedRun): SortedRun[] {
  const outputs = []

  let file: RunEntry[] = []

  for (const entry of source) {
    file.push(entry)

    if (file.length === fileEntries) {
      outputs.push(buildRun(file))
      file = []
    }
  }

  if (file.length > 0) {
    outputs.push(buildRun(file))
  }

  return outputs
}

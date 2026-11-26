import { bytesSplitBlockBloomFilter } from 'knotkit/scalar-sketch'
import { restartPointSortedBlock } from 'knotkit/sorted-block'
import { binaryFuse8StaticFilter } from 'knotkit/static-filter'
import { compactionStore } from './compaction-store'
import { sizeTieredCompaction } from './injectables'
import { type RunEntry, sortedRun } from './sorted-run'
import { FLUSH_ENTRIES, type TraceBatch, flushBatch } from './trace'

export const READ_FILTERS = ['none', 'split-block-bloom', 'binary-fuse-8'] as const
export type ReadFilter = (typeof READ_FILTERS)[number]

function uint32Bytes(value: number): Uint8Array {
  const bytes = new Uint8Array(4)

  new DataView(bytes.buffer).setUint32(0, value)
  return bytes
}

function buildFilter(kind: Exclude<ReadFilter, 'none'>, keys: readonly Uint8Array[]) {
  if (kind === 'binary-fuse-8') {
    return binaryFuse8StaticFilter(keys)
  }

  const bloom = bytesSplitBlockBloomFilter({ expectedEntries: keys.length, targetFalsePositiveProbability: 1 / 256 })

  for (const key of keys) {
    bloom.update(key)
  }

  return { byteLength: bloom.stateByteLength, mightContain: bloom.mightContain }
}

interface ReadCounts {
  queries: number
  candidates: number
  blockLookups: number
}

interface ReadPathResult {
  readonly hits: ReadCounts
  readonly misses: ReadCounts
  readonly filterBytes: number
  readonly buildMilliseconds: number
  readonly values: readonly (number | undefined)[]
  readonly example: { readonly key: number; readonly candidates: number; readonly blockLookups: number } | undefined
}

/** One sorted block per run. Measure only filter construction, after encoding the shared block entries. */
export function replayReadPath(kind: ReadFilter, trace: readonly TraceBatch[], now: () => number): ReadPathResult {
  let blockLookups = 0
  let buildMilliseconds = 0
  const store = compactionStore(sizeTieredCompaction, { flushEntries: FLUSH_ENTRIES, fanout: 4 }, (source) => {
    const run = sortedRun(source)
    const encoded = run.entries.map(([key, value]): readonly [Uint8Array, Uint8Array] => [
      uint32Bytes(key),
      value === null ? new Uint8Array(0) : uint32Bytes(value),
    ])
    const block = restartPointSortedBlock(encoded)
    const started = now()
    const filter =
      kind === 'none'
        ? undefined
        : buildFilter(
            kind,
            encoded.map(([key]) => key),
          )

    if (filter !== undefined) {
      buildMilliseconds += now() - started
    }

    return {
      ...run,
      filterBytes: filter?.byteLength ?? 0,
      lookup(key): RunEntry[1] | undefined {
        const bytes = uint32Bytes(key)

        if (filter !== undefined && !filter.mightContain(bytes)) {
          return undefined
        }

        blockLookups++
        const value = block.get(bytes)

        if (value === undefined || value.length === 0) {
          return value === undefined ? undefined : null
        }

        return new DataView(value.buffer, value.byteOffset, value.byteLength).getUint32(0)
      },
    }
  })
  const hits = { queries: 0, candidates: 0, blockLookups: 0 }
  const misses = { ...hits }
  const values = []

  let example: ReadPathResult['example']

  for (const batch of trace) {
    flushBatch(store, batch.updates)

    for (const key of batch.points) {
      const before = blockLookups
      const { value, runProbes } = store.get(key)
      const probes = blockLookups - before
      const counts = value === undefined ? misses : hits

      counts.queries++
      counts.candidates += runProbes
      counts.blockLookups += probes
      values.push(value)

      // First guaranteed-absent trace key that lies inside multiple run fences.
      if (example === undefined && key % 2 === 1 && value === undefined && runProbes > 1) {
        example = { key, candidates: runProbes, blockLookups: probes }
      }
    }
  }

  return { hits, misses, values, example, buildMilliseconds, filterBytes: store.snapshot().filterBytes }
}

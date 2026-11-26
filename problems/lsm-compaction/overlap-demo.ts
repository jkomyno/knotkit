import type { DemoResult } from '../../scripts/demos/types'
import { compactionStore } from './src/compaction-store'
import { COMPACTION_PRESETS } from './src/injectables'
import type { RunEntry } from './src/sorted-run'
import { flushBatch } from './src/trace'

const keyCount = 4096
const geometry = { flushEntries: 64, fanout: 4 }
const batches = Array.from({ length: keyCount / geometry.flushEntries }, (_unused, batch) =>
  Array.from({ length: geometry.flushEntries }, (_, offset) => batch * geometry.flushEntries + offset),
)

export function overlapDemo(): DemoResult {
  const rows = (['leveled', 'overlap-leveled'] as const).map((kind) => {
    const measure = (spread: boolean) => {
      const store = compactionStore(COMPACTION_PRESETS[kind], geometry)

      for (const batch of batches) {
        flushBatch(
          store,
          batch.map((key): RunEntry => [key, 0]),
        )
      }

      // Permute the same keys across sixteen regions. Every key is still overwritten exactly once.
      let compactedBytes = 0

      for (const batch of batches) {
        const updates = batch.map((index): RunEntry => {
          const key = spread ? (index % 16) * (keyCount / 16) + Math.floor(index / 16) : index

          return [key, 1]
        })

        compactedBytes += flushBatch(store, updates).compactedBytes
      }

      return compactedBytes
    }

    return {
      method: kind === 'leveled' ? 'Full-level' : 'Overlap-only',
      clustered: measure(false),
      spread: measure(true),
    }
  })

  return {
    summary: [
      'Compaction bytes when overwriting the same 4,096 keys once. Each flush holds 64 writes, fanout 4.',
      'Clustered batches update consecutive keys. Spread batches interleave 16 key ranges. Counts exclude initial loading and flushes.',
      ...rows.map(
        ({ method, clustered, spread }) =>
          `${method}: ${clustered.toLocaleString('en-US')} B clustered, ${spread.toLocaleString('en-US')} B spread.`,
      ),
      'Overlap-only rewrites fewer bytes on clustered updates. Spreading each batch across the key space reverses the result.',
    ],
    figures: [
      {
        id: 'overlap-rewrites',
        title: 'Compaction bytes for 4,096 overwrites',
        metrics: [
          { title: 'Clustered updates', unit: 'KiB', ticks: [0, 100, 200, 300, 400] },
          { title: 'Spread updates', unit: 'KiB', ticks: [0, 100, 200, 300, 400] },
        ],
        rows: rows.map(({ method, clustered, spread }) => ({
          method,
          values: [
            { value: clustered / 1024, label: `${(clustered / 1024).toFixed(1)} KiB` },
            { value: spread / 1024, label: `${(spread / 1024).toFixed(1)} KiB` },
          ],
        })),
      },
    ],
  }
}

if (import.meta.main) {
  console.log(overlapDemo().summary.join('\n'))
}

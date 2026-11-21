import type { Demo, DemoResult } from '../../scripts/demos/types'
import { COMPACTION_KINDS, COMPACTION_PRESETS } from './src'
import { FANOUTS, FLUSH_ENTRIES, TRACE_SEED, type TraceShape, compactionTrace, replayTrace } from './src/trace'

const labels = { 'size-tiered': 'Size-tiered', leveled: 'Leveled' }
const defaultFanout = 4

function compare(shape: TraceShape): DemoResult {
  const trace = compactionTrace(shape)
  const results = COMPACTION_KINDS.map((kind, colorIndex) => {
    const samples = FANOUTS.map((fanout) => {
      return replayTrace(COMPACTION_PRESETS[kind], { flushEntries: FLUSH_ENTRIES, fanout }, trace).stats
    })
    return { label: labels[kind], colorIndex, samples }
  })
  const operations = trace.reduce((count, batch) => count + batch.updates.length, 0)
  const { pointQueries, rangeQueries } = results[0].samples[0]
  const ticks = FANOUTS.map((value) => ({ value, label: String(value) }))
  const writeSeries = results.map(({ label, colorIndex, samples }) => ({
    label,
    colorIndex,
    x: FANOUTS,
    y: samples.map((sample) => (sample.flushedBytes + sample.compactedBytes) / sample.inputBytes),
  }))
  const reads = results.map(({ label, colorIndex, samples }) => ({
    label,
    colorIndex,
    x: FANOUTS,
    y: samples.map((sample) => sample.pointRunProbes / sample.pointQueries),
  }))

  return {
    summary: [
      `${shape === 'update-heavy' ? 'Skewed updates and deletes' : 'Distinct inserts'}, seed 0x${TRACE_SEED.toString(16)}.`,
      `${operations} updates, ${pointQueries} point lookups, ${rangeQueries} range scans per policy.`,
      `Fanout ${defaultFanout} of the ${FANOUTS[0]}–${FANOUTS[FANOUTS.length - 1]} sweep:`,
      ...results.map(({ label, samples }) => {
        const sample = samples[FANOUTS.indexOf(defaultFanout)]
        const writes = (sample.flushedBytes + sample.compactedBytes) / sample.inputBytes
        const point = sample.pointRunProbes / sample.pointQueries
        const range = sample.rangeRunProbes / sample.rangeQueries
        return `${label} wrote ${writes.toFixed(2)}× input bytes, searched ${point.toFixed(2)} runs per point lookup and ${range.toFixed(2)} per scan, retained ${sample.storedBytes.toLocaleString('en-US')} B.`
      }),
    ],
    figures: [
      {
        id: shape,
        plots: [
          {
            title: 'Bytes written per input byte',
            xLabel: 'Fanout',
            xTicks: ticks,
            yLabel: 'Write amplification',
            series: writeSeries,
          },
          {
            title: 'Runs searched per point lookup',
            xLabel: 'Fanout',
            xTicks: ticks,
            yLabel: 'Mean run probes',
            series: reads,
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'LSM compaction',
  context:
    'Both policies answer the same queries. Compare how much they rewrite and how many immutable runs they search.',
  build: () => compare('update-heavy'),
  choices: [{ label: 'Insert-only trace', build: () => compare('insert-only') }],
}

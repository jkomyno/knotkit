import { benchmarkSink, layoutRows, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { COMPACTION_KINDS, COMPACTION_PRESETS } from 'src'
import { FLUSH_ENTRIES, compactionTrace, replayTrace } from 'src/trace'

const benchmark = benchmarkTest(test)

const input = compactionTrace('update-heavy')
const geometry = { flushEntries: FLUSH_ENTRIES, fanout: 4 }
const sink = benchmarkSink()

benchmark('replayTrace (trace = update-heavy, fanout = 4)', async ({ bench }) => {
  const rows = layoutRows(COMPACTION_KINDS, COMPACTION_PRESETS).map(([kind, policy]) =>
    bench(kind, () => {
      const { stats } = replayTrace(policy, geometry, input)

      sink[0] = stats.compactedBytes
    }),
  )

  await bench.compare(...rows, { iterations: 20, time: 0, warmupIterations: 5, warmupTime: 0 })
})

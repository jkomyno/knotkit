import {
  MINIMIZER_INDEX_KINDS,
  MINIMIZER_INDEX_LAYOUTS,
  type MinimizerIndexKind,
  READ_CLUSTERING_PRESETS,
  clusterReads,
} from '../../src/index'
import { loadFixtures } from '../support/fixtures'
import { recordIndexCalls } from '../support/index-trace'

/**
 * Retained heap bytes of one index kind holding the simulated corpus's representatives, measured in a process of its
 * own so one kind's garbage cannot land in another's reading. Run with Bun: `bun run memory <kind>`.
 */
const kind = process.argv[2] as MinimizerIndexKind
if (!MINIMIZER_INDEX_KINDS.includes(kind)) {
  console.error(`Pass one of: ${MINIMIZER_INDEX_KINDS.join(', ')}`)
  process.exit(1)
}

const traced = recordIndexCalls(READ_CLUSTERING_PRESETS['map-of-arrays'])
clusterReads(loadFixtures()[0].load().reads, traced.layout)
const additions = traced.calls.filter(([operation]) => operation === 'add').map(([, keys]) => keys)
const copies = 16

function heapUsed(): number {
  Bun.gc(true)
  return process.memoryUsage().heapUsed
}

const before = heapUsed()
const indexes = Array.from({ length: copies }, () => {
  const index = MINIMIZER_INDEX_LAYOUTS[kind]()
  for (const keys of additions) {
    index.add(keys)
  }
  return index
})
const after = heapUsed()

console.log(JSON.stringify({ kind, indexes: indexes.length, bytesPerIndex: Math.round((after - before) / copies) }))

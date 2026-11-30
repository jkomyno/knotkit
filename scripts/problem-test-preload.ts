// Give each problem's unit and dataset suites their own deadline. Bun runs every test file in its own worker with this
// preload, so the deadline follows the file's suite directory.
import { setDefaultTimeout } from 'bun:test'
import path from 'node:path'

const DEFAULT_TIMEOUT_MILLISECONDS = 5_000

const TIMEOUTS: Readonly<Record<string, { readonly dataset: number; readonly unit?: number }>> = {
  'bit-width-allocation': { dataset: 30_000 },
  'budget-allocation': { dataset: 120_000, unit: 30_000 },
  'context-selection': { dataset: 120_000 },
  'diverse-subset-selection': { dataset: 30_000 },
  'live-variables': { dataset: 30_000 },
  'lsm-compaction': { dataset: 20_000 },
  'metric-tsp': { dataset: 600_000 },
  'min-cut': { dataset: 600_000 },
  mst: { dataset: 600_000 },
  'near-duplicate-detection': { dataset: 120_000, unit: 30_000 },
  'nearest-neighbors': { dataset: 120_000, unit: 30_000 },
  'notification-replay': { dataset: 30_000 },
  'per-client-rate-limit': { dataset: 120_000, unit: 30_000 },
  'quantized-dot-product': { dataset: 30_000 },
  'read-clustering': { dataset: 120_000, unit: 30_000 },
  'road-network': { dataset: 600_000 },
  'sliding-window-median': { dataset: 120_000, unit: 30_000 },
  'sliding-window-minimum': { dataset: 120_000, unit: 30_000 },
  'speculative-decoding': { dataset: 120_000, unit: 30_000 },
  tsp: { dataset: 60_000, unit: 30_000 },
  'word-ladder': { dataset: 120_000, unit: 30_000 },
}

const problems = path.resolve(import.meta.dir, '../problems')
const [problem, , suite] = path.relative(problems, Bun.main).split(path.sep)
const timeouts = TIMEOUTS[problem]

if (timeouts === undefined) {
  throw new Error(`problems/${problem} has no deadlines in scripts/problem-test-preload.ts`)
}

setDefaultTimeout(suite === 'dataset' ? timeouts.dataset : (timeouts.unit ?? DEFAULT_TIMEOUT_MILLISECONDS))

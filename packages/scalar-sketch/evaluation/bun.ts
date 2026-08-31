import { cpus, platform, release, totalmem } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { file as bunFile, write as bunWrite } from 'bun'
import * as knotkit from '@knotkit/scalar-sketch'
import { BLOOM_FILTERS_API } from './competitor.ts'
import { EVALUATION_OUTPUT_RELATIVE, stableJson } from './protocol.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import type { EvaluationRawRecord } from './protocol.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

const repositoryRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..')
const rawRoot = resolve(repositoryRoot, EVALUATION_OUTPUT_RELATIVE, 'raw')
const nodeRecords = (await bunFile(resolve(rawRoot, 'node.json')).json()) as EvaluationRawRecord[]
const bundleBytes = {
  knotkit: nodeRecords.find((record) => record.implementation === 'knotkit')?.memory.bundleBytes ?? 0,
  'bloom-filters': nodeRecords.find((record) => record.implementation === 'bloom-filters')?.memory.bundleBytes ?? 0,
}
const environment = {
  os: `${platform()} ${release()} ${process.arch}`,
  cpu: cpus()[0]?.model ?? 'unknown CPU',
  logicalCores: cpus().length,
  memoryBytes: totalmem(),
  powerPolicy: 'AC power; system performance policy not independently pinned',
  runtimeVersion: `Bun ${process.versions['bun'] ?? 'unknown'}`,
  engine: 'JavaScriptCore (Bun build identity above)',
} as const
const records = collectRuntimeEvaluation({
  runtime: 'bun',
  environment,
  knotkit: knotkit as unknown as RuntimeEvaluationOptions['knotkit'],
  bloomFilters: BLOOM_FILTERS_API,
  bundleBytes,
})
await bunWrite(
  resolve(rawRoot, process.argv.includes('--repeat') ? 'repeat-bun.json' : 'bun.json'),
  stableJson(records),
)

import { mkdir, writeFile } from 'node:fs/promises'
import { cpus, platform, release, totalmem } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as knotkit from '../build/index.mjs'
import { measureProductionBundleBytes } from './bundle.ts'
import { BLOOM_FILTERS_API } from './competitor.ts'
import { EVALUATION_OUTPUT_RELATIVE, stableJson } from './protocol.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

const repositoryRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..')
const rawRoot = resolve(repositoryRoot, EVALUATION_OUTPUT_RELATIVE, 'raw')
const repeat = process.argv.includes('--repeat')
const environment = {
  os: `${platform()} ${release()} ${process.arch}`,
  cpu: cpus()[0]?.model ?? 'unknown CPU',
  logicalCores: cpus().length,
  memoryBytes: totalmem(),
  powerPolicy: 'AC power; system performance policy not independently pinned',
  runtimeVersion: process.version,
  engine: `V8 ${process.versions.v8}`,
} as const

await mkdir(rawRoot, { recursive: true })
const records = collectRuntimeEvaluation({
  runtime: 'node',
  environment,
  knotkit: knotkit as unknown as RuntimeEvaluationOptions['knotkit'],
  bloomFilters: BLOOM_FILTERS_API,
  bundleBytes: await measureProductionBundleBytes(),
})
await writeFile(resolve(rawRoot, repeat ? 'repeat-node.json' : 'node.json'), stableJson(records))

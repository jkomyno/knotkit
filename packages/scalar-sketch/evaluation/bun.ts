import * as main from '@knotkit/scalar-sketch'
import * as wire from '@knotkit/scalar-sketch/wire'
import { $ } from 'bun'
import { BLOOM_FILTERS_API } from './competitor.ts'
import { EVALUATION_OUTPUT_RELATIVE, stableJson } from './protocol.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import { measureProductionBundleBytes } from './bundle.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

const repositoryRoot = Bun.fileURLToPath(new URL('../../..', import.meta.url))
const rawRoot = `${repositoryRoot}/${EVALUATION_OUTPUT_RELATIVE}/raw`
await $`mkdir -p ${rawRoot}`
const environment = {
  os: Bun.env['OSTYPE'] ?? 'unknown operating system',
  cpu: 'unavailable through Bun',
  logicalCores: navigator.hardwareConcurrency,
  memoryBytes: null,
  powerPolicy: 'AC power; system performance policy not independently pinned',
  runtimeVersion: `Bun ${Bun.version}`,
  engine: 'JavaScriptCore',
} as const
const records = collectRuntimeEvaluation({
  runtime: 'bun',
  environment,
  knotkit: { ...main, ...wire } as unknown as RuntimeEvaluationOptions['knotkit'],
  bloomFilters: BLOOM_FILTERS_API,
  bundleBytes: await measureProductionBundleBytes(),
})
await Bun.write(`${rawRoot}/${Bun.argv.includes('--repeat') ? 'repeat-bun.json' : 'bun.json'}`, stableJson(records))

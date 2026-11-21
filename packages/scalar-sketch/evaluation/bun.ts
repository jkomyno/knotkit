import * as main from 'knotkit/scalar-sketch'
import * as wire from 'knotkit/scalar-sketch/wire'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { BLOOM_FILTERS_API } from './competitor.ts'
import { stableJson } from './protocol.ts'
import {
  EVALUATION_OUTPUT_RELATIVE,
  KNOTKIT_EVALUATION_REVISION,
  REPOSITORY_ROOT,
  machineEnvironment,
} from './revision.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import { measureProductionBundleBytes } from './bundle.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

const rawRoot = `${REPOSITORY_ROOT}/${EVALUATION_OUTPUT_RELATIVE}/raw`
const {
  values: { output, repeat },
} = parseArgs({
  args: Bun.argv.slice(2),
  options: { output: { type: 'string' }, repeat: { type: 'boolean' } },
})
const outputPath = output ?? `${rawRoot}/${repeat ? 'repeat-bun.json' : 'bun.json'}`
await mkdir(dirname(outputPath), { recursive: true })
const environment = {
  ...machineEnvironment(),
  runtimeVersion: `Bun ${Bun.version}`,
  engine: 'JavaScriptCore',
} as const
const records = collectRuntimeEvaluation({
  runtime: 'bun',
  knotkitRevision: KNOTKIT_EVALUATION_REVISION,
  environment,
  knotkit: { ...main, ...wire } as unknown as RuntimeEvaluationOptions['knotkit'],
  bloomFilters: BLOOM_FILTERS_API,
  bundleBytes: await measureProductionBundleBytes(),
})
await Bun.write(outputPath, stableJson(records))

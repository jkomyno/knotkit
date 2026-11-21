import * as main from 'knotkit/scalar-sketch'
import * as wire from 'knotkit/scalar-sketch/wire'
import { KNOTKIT_PACKAGE_VERSION } from 'knotkit/wire'
import { $ } from 'bun'
import { mkdir } from 'node:fs/promises'
import { arch, cpus, release, totalmem, type } from 'node:os'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { BLOOM_FILTERS_API } from './competitor.ts'
import { EVALUATION_OUTPUT_RELATIVE, stableJson } from './protocol.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import { measureProductionBundleBytes } from './bundle.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

const repositoryRoot = Bun.fileURLToPath(new URL('../../..', import.meta.url))
const rawRoot = `${repositoryRoot}/${EVALUATION_OUTPUT_RELATIVE}/raw`
const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: { output: { type: 'string' }, repeat: { type: 'boolean' } },
})
const outputPath = values.output ?? `${rawRoot}/${values.repeat ? 'repeat-bun.json' : 'bun.json'}`
await mkdir(dirname(outputPath), { recursive: true })
const revision =
  values.output === undefined
    ? undefined
    : (await $`git -C ${repositoryRoot} describe --always --abbrev=12 --dirty --exclude='*'`.text()).trim()
const environment = {
  os: revision === undefined ? (Bun.env['OSTYPE'] ?? 'unknown operating system') : `${type()} ${release()} ${arch()}`,
  cpu: revision === undefined ? 'unavailable through Bun' : (cpus()[0]?.model ?? 'unknown CPU'),
  logicalCores: navigator.hardwareConcurrency,
  memoryBytes: revision === undefined ? null : totalmem(),
  powerPolicy:
    revision === undefined
      ? 'AC power; system performance policy not independently pinned'
      : 'system performance policy not independently pinned',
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
await Bun.write(
  outputPath,
  stableJson(
    revision === undefined
      ? records
      : records.map((record) =>
          record.implementation === 'knotkit'
            ? { ...record, implementationRevision: `knotkit@${KNOTKIT_PACKAGE_VERSION}+${revision}` }
            : record,
        ),
  ),
)

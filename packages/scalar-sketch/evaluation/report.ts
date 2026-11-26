import { readdir, readFile as readTextFile, writeFile as writeTextFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import {
  BLOOM_ACCURACY_ABSENT_OFFSET,
  BLOOM_ACCURACY_ABSENT_QUERIES,
  EVALUATION_ACCURACY_REPETITIONS,
  EVALUATION_CASES,
  EVALUATION_CASE_SCOPE,
  EVALUATION_SCALAR_KINDS,
  MINHASH_ACCURACY_OVERLAPS,
} from './cases.ts'
import type { EvaluationFamily, EvaluationRuntime } from './cases.ts'
import type { EvaluationAccuracyClaim, EvaluationClaim, EvaluationClaims, EvaluationRawRecord } from './protocol.ts'
import {
  EVALUATION_MATERIALITY_FLOOR,
  EVALUATION_MEASURED_REPETITIONS,
  EVALUATION_REPEATABILITY_FLOOR,
  EVALUATION_SCHEMA_VERSION,
  EVALUATION_WARMUP_REPETITIONS,
  stableJson,
  median,
  summarizeAccuracy,
} from './protocol.ts'
import {
  EVALUATION_GIT_HEAD,
  EVALUATION_OUTPUT_RELATIVE,
  EVALUATION_PACKAGE_VERSION,
  EVALUATION_SOURCE_REVISION,
  KNOTKIT_EVALUATION_REVISION,
  REPOSITORY_ROOT,
} from './revision.ts'

const OUTPUT_ROOT = `${REPOSITORY_ROOT}/${EVALUATION_OUTPUT_RELATIVE}`
const RAW_ROOT = `${OUTPUT_ROOT}/raw`
const RUNTIMES = ['bun', 'webview'] as const
const ACCURACY_WORKLOADS: Readonly<Record<EvaluationFamily, string>> = {
  'split-block-bloom-filter': `${EVALUATION_CASE_SCOPE.inputSize} inserted values and ${BLOOM_ACCURACY_ABSENT_QUERIES} known-absent queries per repetition in disjoint windows starting at stream offset ${BLOOM_ACCURACY_ABSENT_OFFSET}`,
  hyperloglog: 'cardinality error after 256 distinct updates per repetition',
  'count-min-sketch': '32 frequency queries after eight unit updates per key; maximum overestimate divided by 256',
  minhash: 'Jaccard error across three overlap ratios within each 256-value window',
}

interface EvaluationRuntimeGap {
  readonly runtime: EvaluationRuntime
  readonly reason: string
}

const WORKLOAD_SCOPE = {
  ...EVALUATION_CASE_SCOPE,
  scalarKinds: EVALUATION_SCALAR_KINDS,
  accuracyRepetitions: EVALUATION_ACCURACY_REPETITIONS,
  aggregation: 'maximum-across-repetitions-overlaps-and-scalar-kinds',
} as const

function resolve(root: string, ...segments: string[]): string {
  let url = pathToFileURL(`${root}/`)

  for (const segment of segments) {
    url = new URL(segment, url)
  }

  return fileURLToPath(url)
}

function relative(root: string, file: string): string {
  return file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file
}

async function readFile(path: string): Promise<string> {
  return readTextFile(path, 'utf8')
}

async function writeFile(path: string, value: string): Promise<void> {
  await writeTextFile(path, value)
}

async function jsonFileNames(path: string): Promise<string[]> {
  const names: string[] = []

  for (const name of await readdir(path)) {
    if (name.endsWith('.json')) {
      names.push(name)
    }
  }

  return names
}

interface EvaluationManifest {
  readonly schemaVersion: typeof EVALUATION_SCHEMA_VERSION
  readonly package: 'knotkit/scalar-sketch'
  readonly packageVersion: string
  readonly sourceRevision: string
  readonly gitHead: string
  readonly workingTree: 'clean' | 'dirty'
  readonly sourceConfigSha256: string
  readonly harnessSha256: string
  readonly scope: typeof WORKLOAD_SCOPE & { readonly unmeasuredRuntimes?: readonly EvaluationRuntimeGap[] }
  readonly protocol: {
    readonly warmups: 10
    readonly measuredRepetitions: 7
    readonly invocationsPerSample: '64 for batched update/query, 512 for scalar operations, and 16 for MinHash construction'
    readonly isolation: 'fresh process or page per runtime pass'
    readonly contenderOrder: 'seeded xorshift32 permutation by case index'
    readonly invalidRunRules: readonly string[]
    readonly materialityFloor: 0.1
    readonly repeatabilityFloor: 0.35
    readonly allocationPolicy: string
    readonly garbageCollectionPolicy: string
    readonly runtimeFlags: Readonly<Record<'bun' | 'webview', string>>
    readonly bundlePolicy: string
  }
  readonly competitors: readonly {
    readonly package: string
    readonly version: string
    readonly status: 'selected' | 'inventory-only'
    readonly classification: string
    readonly reason: string
  }[]
  readonly environments: readonly Pick<EvaluationRawRecord, 'runtime' | 'environment'>[]
  readonly files: Readonly<Record<string, string>>
  readonly lockfileSha256: string
  readonly runtimeFixtureSha256: string
}

function recordReference(record: EvaluationRawRecord, repeated = false): string {
  return `raw/${repeated ? 'repeat-' : ''}${record.runtime}.json#${record.caseId}|${record.implementation}|${record.operation}`
}

function hardware(record: EvaluationRawRecord): string {
  return `${record.environment.cpu}; ${record.environment.logicalCores} logical cores; ${record.environment.memoryBytes ?? 'unknown'} bytes memory; ${record.environment.os}; ${record.environment.powerPolicy}`
}

function sortedRecords(records: readonly EvaluationRawRecord[]): EvaluationRawRecord[] {
  return records.toSorted((left, right) =>
    [left.caseId, left.runtime, left.operation, left.implementation]
      .join('|')
      .localeCompare([right.caseId, right.runtime, right.operation, right.implementation].join('|')),
  )
}

function matchingRecord(
  records: readonly EvaluationRawRecord[],
  source: EvaluationRawRecord,
): EvaluationRawRecord | undefined {
  return records.find(
    (record) =>
      record.caseId === source.caseId &&
      record.runtime === source.runtime &&
      record.implementation === source.implementation &&
      record.operation === source.operation,
  )
}

function repeatable(primary: EvaluationRawRecord, repeated: EvaluationRawRecord): boolean {
  const relativeChange = Math.abs(primary.median - repeated.median) / Math.max(1, primary.median)
  const observedNoise = Math.max(
    primary.uncertainty.value / Math.max(1, primary.median),
    repeated.uncertainty.value / Math.max(1, repeated.median),
  )

  return relativeChange <= Math.max(EVALUATION_REPEATABILITY_FLOOR, observedNoise * 4) + 0.01
}

function materialWinner(
  knotkit: EvaluationRawRecord,
  competitor: EvaluationRawRecord,
): 'knotkit' | 'bloom-filters' | undefined {
  const advantage = Math.abs(knotkit.median - competitor.median) / Math.max(knotkit.median, competitor.median)
  const noise = Math.max(
    knotkit.uncertainty.value / Math.max(1, knotkit.median),
    competitor.uncertainty.value / Math.max(1, competitor.median),
  )

  if (advantage < Math.max(EVALUATION_MATERIALITY_FLOOR, noise * 2)) {
    return undefined
  }

  return competitor.median < knotkit.median ? 'bloom-filters' : 'knotkit'
}

export function generateClaims(
  records: readonly EvaluationRawRecord[],
  rerunRecords: readonly EvaluationRawRecord[] = [],
): EvaluationClaim[] {
  const claims: EvaluationClaim[] = []
  const admitted = records.filter((record) => record.admitted)

  for (const knotkit of admitted.filter((record) => record.implementation === 'knotkit')) {
    const competitor = admitted.find(
      (record) =>
        record.implementation === 'bloom-filters' &&
        record.caseId === knotkit.caseId &&
        record.runtime === knotkit.runtime &&
        record.operation === knotkit.operation,
    )

    if (competitor === undefined) {
      continue
    }

    const repeatedKnotkit = matchingRecord(rerunRecords, knotkit)
    const repeatedCompetitor = matchingRecord(rerunRecords, competitor)

    if (
      repeatedKnotkit === undefined ||
      repeatedCompetitor === undefined ||
      !repeatedKnotkit.admitted ||
      !repeatedCompetitor.admitted ||
      !repeatable(knotkit, repeatedKnotkit) ||
      !repeatable(competitor, repeatedCompetitor)
    ) {
      continue
    }

    const primaryWinner = materialWinner(knotkit, competitor)
    const repeatedWinner = materialWinner(repeatedKnotkit, repeatedCompetitor)

    if (primaryWinner === undefined || repeatedWinner !== primaryWinner) {
      continue
    }

    const competitorWon = primaryWinner === 'bloom-filters'

    claims.push({
      id: `${knotkit.caseId}/${knotkit.runtime}/${knotkit.operation}/material-result`,
      scope: 'material-result',
      family: knotkit.family,
      scalarKind: knotkit.scalarKind,
      operation: knotkit.operation,
      configuration: knotkit.configuration,
      dataset: knotkit.dataset,
      runtime: knotkit.runtime,
      hardware: hardware(knotkit),
      competitorRevision: competitor.implementationRevision,
      metric: 'nanoseconds-per-operation',
      uncertainty: `Primary MADs: Knotkit ${knotkit.uncertainty.value.toFixed(3)}, competitor ${competitor.uncertainty.value.toFixed(3)}; repeat MADs: Knotkit ${repeatedKnotkit.uncertainty.value.toFixed(3)}, competitor ${repeatedCompetitor.uncertainty.value.toFixed(3)}; controlled-rerun floor 35%`,
      admittedRawRecords: [
        recordReference(knotkit),
        recordReference(competitor),
        recordReference(repeatedKnotkit, true),
        recordReference(repeatedCompetitor, true),
      ],
      statement: competitorWon
        ? `competitor win: bloom-filters@3.0.4 was materially faster for this pinned ${knotkit.operation} case.`
        : `Knotkit win: knotkit/scalar-sketch was materially faster for this pinned ${knotkit.operation} case.`,
    })
  }

  return claims.toSorted((left, right) => left.id.localeCompare(right.id))
}

export function generateAccuracyClaims(records: readonly EvaluationRawRecord[]): EvaluationAccuracyClaim[] {
  const groups = Map.groupBy(
    sortedRecords(records).filter(
      ({ implementation, operation }) => implementation === 'knotkit' && operation === 'query',
    ),
    ({ runtime, family }) => `${runtime}/${family}`,
  )

  return [...groups.values()].map((group) => {
    const worst = group.reduce((left, right) => (left.accuracy.observed >= right.accuracy.observed ? left : right))

    return {
      family: worst.family,
      runtime: worst.runtime,
      metric: worst.accuracy.metric,
      targetMaximum: worst.accuracy.targetMaximum,
      measured: worst.accuracy.observed,
      sampleSize: worst.accuracy.sampleSize,
      repetitions: worst.accuracy.repetitions,
      median: median(group.flatMap(({ accuracy: result }) => result.drawErrors)),
      worstRepetition: { scalarKind: worst.scalarKind, ...worst.accuracy.worstRepetition },
      ...worst.accuracy.bloomCounts,
      ...(worst.family === 'minhash' ? { overlaps: MINHASH_ACCURACY_OVERLAPS } : {}),
      configuration: worst.configuration,
      workload: ACCURACY_WORKLOADS[worst.family],
      rawRecords: group.map((record) => recordReference(record)),
    }
  })
}

export function renderEvaluationReport(
  records: readonly EvaluationRawRecord[],
  { accuracy, timing: claims }: EvaluationClaims,
  gaps: readonly EvaluationRuntimeGap[] = [],
): string {
  const primary = sortedRecords(records)
  const environments = new Map(primary.map(({ runtime, environment }) => [runtime, environment]))
  const accuracyMilliseconds = new Map<EvaluationRuntime, number>()

  for (const { runtime, accuracy: observation, operation } of records) {
    if (operation === 'query') {
      accuracyMilliseconds.set(runtime, (accuracyMilliseconds.get(runtime) ?? 0) + observation.elapsedMilliseconds)
    }
  }

  const lines = [
    `# \`knotkit/scalar-sketch\` ${EVALUATION_PACKAGE_VERSION} evaluation`,
    '',
    `Source revision \`${EVALUATION_SOURCE_REVISION}\` (Git HEAD \`${EVALUATION_GIT_HEAD}\`).`,
    '',
    '## Measured accuracy',
    '',
    `Dataset \`${WORKLOAD_SCOPE.dataset}\`, sketch seed ${WORKLOAD_SCOPE.seed}, case input size ${WORKLOAD_SCOPE.inputSize}, timing batch size ${WORKLOAD_SCOPE.batchSize}. All families use ${WORKLOAD_SCOPE.accuracyRepetitions} disjoint windows per scalar case. The maximum and median span repetitions, overlaps where applicable, and the four scalar kinds (${WORKLOAD_SCOPE.scalarKinds.join(', ')}). Sample size counts queries or estimates per scalar case. Bloom counts describe the worst repetition. Timing uses seven separate measured repetitions.`,
    '',
    `MinHash exact Jaccard ratios are ${MINHASH_ACCURACY_OVERLAPS.map(({ jaccard }) => jaccard).join(', ')} in every window. Repetition indices and input offsets start at zero.`,
    '',
    ...[...environments].map(
      ([runtime, environment]) =>
        `- ${runtime}: ${environment.runtimeVersion}, ${environment.engine}, ${environment.os}, ${environment.cpu}, ${environment.logicalCores} logical cores.`,
    ),
    ...gaps.map(({ runtime, reason }) => `- **${runtime} unmeasured.** ${reason}`),
    '',
    'Accuracy wall time sums case execution for Knotkit and the baseline, including setup and excluding bundling and timing samples.',
    '',
    ...[...accuracyMilliseconds].map(([runtime, milliseconds]) => `- ${runtime}: ${milliseconds.toFixed(3)} ms.`),
    '',
    '| Family | Runtime | Metric | Target maximum | Maximum | Median | Worst repetition (kind, index, offset, overlap) | False positives / absent queries | Sample size per scalar case | Configuration | Target result |',
    '| --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | --- | --- |',
  ]

  for (const claim of accuracy) {
    const counts = claim.absentQueries === undefined ? '—' : `${claim.falsePositives} / ${claim.absentQueries}`
    const { scalarKind, index, offset, overlap } = claim.worstRepetition
    const worst = `${scalarKind}, ${index}, ${offset}, ${overlap ?? '—'}`

    lines.push(
      `| ${claim.family} | ${claim.runtime} | ${claim.metric} | ${claim.targetMaximum} | ${claim.measured} | ${claim.median} | ${worst} | ${counts} | ${claim.sampleSize} | \`${claim.configuration}\` | ${claim.measured > claim.targetMaximum ? '**MISSED TARGET**' : 'Met'} |`,
    )
  }

  const baselineMisses = primary.filter(
    (record) =>
      record.implementation === 'bloom-filters' &&
      record.operation === 'query' &&
      record.accuracy.observed > record.accuracy.targetMaximum,
  )

  if (baselineMisses.length > 0) {
    lines.push('', '### Baseline accuracy target misses', '')

    for (const record of baselineMisses) {
      const observation = record.accuracy

      lines.push(
        `- **MISSED TARGET** \`${record.implementationRevision}\`, \`${record.caseId}\` on ${record.runtime}: measured ${observation.metric} ${observation.observed} against ${observation.targetMaximum} with sample size ${observation.sampleSize}. See \`${recordReference(record)}\`.`,
      )
    }
  }

  lines.push(
    '',
    'Accuracy values apply to the workloads and environments above. The targets are acceptance criteria for these cases.',
    '',
    '## Protocol',
    '',
    '- Ten warmup repetitions and seven measured repetitions per operation.',
    '- Each sample uses 64 invocations for batched update/query, 512 for scalar operations, and 16 for MinHash construction, then reports nanoseconds per underlying operation.',
    '- Fresh Bun process or Bun.WebView page per runtime pass; a pinned xorshift32 schedule randomizes contender order by case.',
    '- Update boundaries include scalar adaptation and hashing for both implementations. Bloom membership and Count-Min frequency queries do too; HyperLogLog cardinality and MinHash similarity queries operate on precomputed sketch state.',
    '- Values are medians in nanoseconds per operation; uncertainty is median absolute deviation (MAD).',
    '- The materiality floor is 10%; overlapping noise suppresses comparative statements.',
    '- A comparative statement requires both implementations to repeat within the larger of 35% or four times their observed relative MAD, preserve the same winner, and independently clear the 10% materiality and two-MAD noise gates in both runs. Other cells remain in raw data but are claim-suppressed.',
    '- Heap deltas are unavailable for claim use; exact logical state and byte artifacts are recorded separately.',
    '- Serialized bytes are not like-for-like: Knotkit records canonical binary v1, while `bloom-filters` records UTF-8 JSON from `saveAsJSON()`.',
    '- Bundle bytes are not like-for-like: Knotkit bundles workspace source through `@knotkit/source`, while `bloom-filters` bundles selected published distribution modules. Neither byte column supports an efficiency claim.',
    '',
    '## Admitted results',
    '',
    '| Case | Runtime | Implementation | Operation | Median ns/op | MAD | Accuracy | State bytes | Serialized bytes | Bundle bytes |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  )

  for (const record of primary.filter((candidate) => candidate.admitted)) {
    lines.push(
      `| ${record.caseId} | ${record.runtime} | ${record.implementation} | ${record.operation} | ${record.median.toFixed(2)} | ${record.uncertainty.value.toFixed(2)} | ${record.accuracy.observed} | ${record.memory.typedStateBytes} | ${record.memory.serializedBytes} | ${record.memory.bundleBytes} |`,
    )
  }

  lines.push('', '## Material results', '')

  if (claims.length === 0) {
    lines.push('No comparison cleared the materiality, within-run noise, and controlled-rerun gates.')
  } else {
    for (const claim of claims) {
      lines.push(`- ${claim.statement} Evidence: ${claim.admittedRawRecords.join(', ')}.`)
    }
  }

  const grouped = new Map<string, Set<string>>()

  for (const claim of claims) {
    const key = `${claim.family}/${claim.scalarKind}/${claim.runtime}`
    const directions = grouped.get(key) ?? new Set<string>()

    directions.add(claim.statement.startsWith('competitor win') ? 'competitor' : 'knotkit')
    grouped.set(key, directions)
  }

  const crossovers = [...grouped.entries()].filter(([, directions]) => directions.size > 1)

  lines.push('', '## Retained counterevidence', '')
  const competitorWins = claims.filter((claim) => claim.statement.startsWith('competitor win'))

  if (competitorWins.length === 0) {
    lines.push('- No material competitor win appeared in this run; raw competitor samples remain retained.')
  } else {
    for (const claim of competitorWins) {
      lines.push(`- ${claim.statement} (${claim.id})`)
    }
  }

  if (crossovers.length === 0) {
    lines.push('- No material crossover appeared in this run; operation-level raw samples remain retained.')
  } else {
    for (const [key] of crossovers) {
      lines.push(`- crossover: ${key} has material results in both directions.`)
    }
  }

  lines.push(
    '',
    '## Baseline limits',
    '',
    '- `bloom-filters@3.0.4` is admitted for Bloom, HyperLogLog, and Count-Min with hashing and scalar adaptation inside timed calls.',
    '- Its MinHash factory is contextual because it creates an unseeded numeric-only schedule that cannot match the frozen v1 schedule.',
    '- `bloomfilter@1.1.0`, `hyperloglog-lite@1.0.2`, `faster-count-min-sketch@1.0.2`, and `minhash@0.0.9` are inventory-only candidates; no claim relies on them.',
    '',
    '## Reproduction',
    '',
    '```bash',
    'bun --bun run --filter knotkit evaluate:bun',
    ...(gaps.length === 0
      ? [
          'bun --bun run --filter knotkit evaluate:webview',
          'bun --bun run --filter knotkit evaluate:report',
          'bun --bun run --filter knotkit evaluate:verify',
        ]
      : ['bun --bun run --filter knotkit evaluate:report --webview-unavailable "<reason>"']),
    '```',
    '',
  )
  return lines.join('\n')
}

async function sha256(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : Uint8Array.from(value)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))

  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function readRaw(name: string): Promise<EvaluationRawRecord[]> {
  return JSON.parse(await readFile(resolve(RAW_ROOT, name))) as EvaluationRawRecord[]
}

async function treeDigest(files: readonly string[]): Promise<string> {
  const entries: string[] = []

  for (const file of files.toSorted()) {
    entries.push(relative(REPOSITORY_ROOT, file), '\0', await sha256(await readFile(file)), '\0')
  }

  return sha256(entries.join(''))
}

async function recursiveTypeScriptFiles(root: string): Promise<string[]> {
  const files: string[] = []

  for (const name of await readdir(root, { recursive: true })) {
    if (name.endsWith('.ts')) {
      files.push(resolve(root, name))
    }
  }

  return files
}

const SIBLING_MODULE_IMPORT = /^(?:\}|import|export)[^\n]*?\bfrom\s+'knotkit\/([a-z0-9-]+)(?:\/wire)?'/gm

/** Every module the given one reaches through `knotkit/<name>` imports, itself excluded. */
async function moduleDependencyClosure(packagesRoot: string, moduleName: string): Promise<string[]> {
  const pending = [moduleName]
  const visited = new Set<string>()

  while (pending.length > 0) {
    const name = pending.pop()

    if (name === undefined || visited.has(name)) {
      continue
    }

    visited.add(name)

    for (const file of await recursiveTypeScriptFiles(resolve(packagesRoot, `${name}/src`))) {
      for (const match of (await readFile(file)).matchAll(SIBLING_MODULE_IMPORT)) {
        const sibling = match[1]

        if (sibling !== undefined) {
          pending.push(sibling)
        }
      }
    }
  }

  visited.delete(moduleName)
  return [...visited].toSorted()
}

export async function sourceConfigFiles(): Promise<string[]> {
  const packagesRoot = resolve(REPOSITORY_ROOT, 'packages')
  const moduleRoot = resolve(packagesRoot, 'scalar-sketch')
  const source = await recursiveTypeScriptFiles(resolve(moduleRoot, 'src'))
  const dependencies = await moduleDependencyClosure(packagesRoot, 'scalar-sketch')
  const dependencySources = await Promise.all(
    dependencies.map((dependency) => recursiveTypeScriptFiles(resolve(packagesRoot, `${dependency}/src`))),
  )

  return [
    ...source,
    ...dependencySources.flat(),
    resolve(packagesRoot, 'package.json'),
    resolve(packagesRoot, 'tsconfig.json'),
    resolve(packagesRoot, 'tsconfig.build.json'),
    resolve(packagesRoot, 'tsdown.config.mts'),
    resolve(packagesRoot, 'vitest.config.ts'),
    resolve(moduleRoot, '__tests__/runtime/webview.test.ts'),
    resolve(moduleRoot, '__tests__/runtime/webview-page.ts'),
    resolve(moduleRoot, '__tests__/runtime/webview.d.ts'),
    resolve(moduleRoot, 'evaluation/webview.ts'),
    resolve(moduleRoot, 'evaluation/webview-page.ts'),
    resolve(moduleRoot, 'evaluation/webview.d.ts'),
  ]
}

async function harnessFiles(): Promise<string[]> {
  const packageRoot = resolve(REPOSITORY_ROOT, 'packages/scalar-sketch')
  const evaluationRoot = resolve(packageRoot, 'evaluation')
  const evaluation = await recursiveTypeScriptFiles(evaluationRoot)
  const benches = await recursiveTypeScriptFiles(resolve(packageRoot, '__tests__/bench'))

  return [...evaluation, ...benches, resolve(packageRoot, '__tests__/unit/evaluation.test.ts')]
}

function validateRawRecords(records: readonly EvaluationRawRecord[], runtimes: readonly EvaluationRuntime[]): void {
  const seen = new Set<string>()

  for (const record of records) {
    const key = `${record.caseId}/${record.runtime}/${record.implementation}/${record.operation}`

    if (seen.has(key)) {
      throw new Error(`Duplicate raw evaluation record for ${key}`)
    }

    seen.add(key)

    if (record.schemaVersion !== EVALUATION_SCHEMA_VERSION) {
      throw new Error('Unsupported raw evaluation schema')
    }

    if (
      record.samples.length !== EVALUATION_MEASURED_REPETITIONS ||
      record.samples.some((sample) => !Number.isFinite(sample) || sample < 0)
    ) {
      throw new Error(`Invalid timing samples for ${record.caseId}/${record.runtime}/${record.operation}`)
    }

    const evaluationCase = EVALUATION_CASES.find(({ id }) => id === record.caseId)

    if (
      evaluationCase === undefined ||
      record.family !== evaluationCase.family ||
      record.scalarKind !== evaluationCase.scalarKind ||
      record.seed !== evaluationCase.seed
    ) {
      throw new Error(`Unexpected evaluation case metadata for ${key}`)
    }

    if (record.implementation === 'knotkit' && record.implementationRevision !== KNOTKIT_EVALUATION_REVISION) {
      throw new Error(`Unexpected Knotkit revision for ${record.caseId}/${record.runtime}/${record.operation}`)
    }

    const { metric, targetMaximum, admitted, elapsedMilliseconds, drawErrors, ...summary } = record.accuracy
    const drawsPerRepetition = evaluationCase.family === 'minhash' ? MINHASH_ACCURACY_OVERLAPS.length : 1

    if (
      metric !== evaluationCase.accuracy.metric ||
      targetMaximum !== evaluationCase.accuracy.targetMaximum ||
      !Number.isFinite(elapsedMilliseconds) ||
      elapsedMilliseconds < 0 ||
      !Array.isArray(drawErrors) ||
      drawErrors.length !== EVALUATION_ACCURACY_REPETITIONS * drawsPerRepetition ||
      drawErrors.some((error) => !Number.isFinite(error) || error < 0)
    ) {
      throw new Error(`Invalid accuracy data for ${key}`)
    }

    if (
      metric === 'false-positive-rate' &&
      drawErrors.some((rate) => rate > 1 || !Number.isInteger(rate * BLOOM_ACCURACY_ABSENT_QUERIES))
    ) {
      throw new Error(`Invalid Bloom draw rates for ${key}`)
    }

    if (
      !isDeepStrictEqual(summary, summarizeAccuracy(evaluationCase, drawErrors)) ||
      admitted !== summary.observed <= targetMaximum
    ) {
      throw new Error(`Accuracy summary or admission disagrees with the repeated draws for ${key}`)
    }
  }

  for (const evaluationCase of EVALUATION_CASES) {
    for (const runtime of evaluationCase.runtimeCoverage.filter((candidate) => runtimes.includes(candidate))) {
      for (const operation of ['construction', 'update', 'query', 'merge', 'reduce', 'serialize', 'restore'] as const) {
        if (
          !records.some(
            (record) =>
              record.caseId === evaluationCase.id &&
              record.runtime === runtime &&
              record.implementation === 'knotkit' &&
              record.operation === operation,
          )
        ) {
          throw new Error(`Missing Knotkit record for ${evaluationCase.id}/${runtime}/${operation}`)
        }
      }
    }
  }
}

async function readRuntimeRecords(runtimes: readonly EvaluationRuntime[], prefix = ''): Promise<EvaluationRawRecord[]> {
  return (
    await Promise.all(
      runtimes.map(async (runtime) => {
        const name = `${prefix}${runtime}.json`
        const records = await readRaw(name)

        if (records.some((record) => record.runtime !== runtime)) {
          throw new Error(`Unexpected runtime in ${name}`)
        }

        return records
      }),
    )
  ).flat()
}

async function repeatedRecords(runtimes: readonly EvaluationRuntime[]): Promise<EvaluationRawRecord[]> {
  try {
    return await readRuntimeRecords(runtimes, 'repeat-')
  } catch (error: unknown) {
    if ((error as { readonly code?: unknown }).code === 'ENOENT') {
      return []
    }

    throw error
  }
}

async function createManifest(
  files: Readonly<Record<string, string>>,
  records: readonly EvaluationRawRecord[],
  unmeasuredRuntimes: readonly EvaluationRuntimeGap[],
): Promise<EvaluationManifest> {
  const environments = [
    ...new Map(records.map(({ runtime, environment }) => [runtime, { runtime, environment }])).values(),
  ]
  const sourceConfigSha256 = await treeDigest(await sourceConfigFiles())

  return {
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    package: 'knotkit/scalar-sketch',
    packageVersion: EVALUATION_PACKAGE_VERSION,
    sourceRevision: EVALUATION_SOURCE_REVISION,
    gitHead: EVALUATION_GIT_HEAD,
    workingTree: EVALUATION_SOURCE_REVISION.endsWith('-dirty') ? 'dirty' : 'clean',
    sourceConfigSha256,
    harnessSha256: await treeDigest(await harnessFiles()),
    scope: { ...WORKLOAD_SCOPE, ...(unmeasuredRuntimes.length > 0 ? { unmeasuredRuntimes } : {}) },
    protocol: {
      warmups: EVALUATION_WARMUP_REPETITIONS,
      measuredRepetitions: EVALUATION_MEASURED_REPETITIONS,
      invocationsPerSample: '64 for batched update/query, 512 for scalar operations, and 16 for MinHash construction',
      isolation: 'fresh process or page per runtime pass',
      contenderOrder: 'seeded xorshift32 permutation by case index',
      invalidRunRules: [
        'accuracy or deterministic correctness fails admission for timing claims',
        'hash cost or timed boundary differs',
        'sample is non-finite or negative',
        'Bun.WebView main-thread workload exceeds its case budget',
      ],
      materialityFloor: EVALUATION_MATERIALITY_FLOOR,
      repeatabilityFloor: EVALUATION_REPEATABILITY_FLOOR,
      allocationPolicy:
        'Construction, serialization, and restoration include allocation; steady update/query setup is outside timing.',
      garbageCollectionPolicy: 'No forced GC; fresh runtime isolation and raw outlier retention are used.',
      runtimeFlags: {
        bun: '--conditions=@knotkit/source',
        webview: 'Bun.WebView on the main page thread',
      },
      bundlePolicy:
        'Vite 8 browser build with write=false, minify=false, target=esnext, and identical dependency inclusion policy.',
    },
    competitors: [
      {
        package: 'bloom-filters',
        version: '3.0.4',
        status: 'selected',
        classification: 'qualifying except MinHash',
        reason: 'Pure JavaScript xxhashjs path; MinHash schedule cannot be deterministically matched.',
      },
      ...['bloomfilter@1.1.0', 'hyperloglog-lite@1.0.2', 'faster-count-min-sketch@1.0.2', 'minhash@0.0.9'].map(
        (candidate) => ({
          package: candidate.slice(0, candidate.lastIndexOf('@')),
          version: candidate.slice(candidate.lastIndexOf('@') + 1),
          status: 'inventory-only' as const,
          classification: 'not admitted or timed',
          reason:
            'Not selected after the pinned cross-family baseline covered the applicable structure; no report claim relies on it.',
        }),
      ),
    ],
    environments,
    files,
    lockfileSha256: await sha256(await readFile(resolve(REPOSITORY_ROOT, 'bun.lock'))),
    runtimeFixtureSha256: await sha256(
      await readFile(resolve(REPOSITORY_ROOT, 'packages/scalar-sketch/__tests__/runtime/expected.json')),
    ),
  }
}

export async function writeEvaluationReport(gaps: readonly EvaluationRuntimeGap[] = []): Promise<void> {
  const runtimes = RUNTIMES.filter((runtime) => !gaps.some((gap) => gap.runtime === runtime))
  const rawNames = (await jsonFileNames(RAW_ROOT)).toSorted()
  const allowed = runtimes.flatMap((runtime) => [`${runtime}.json`, `repeat-${runtime}.json`])

  for (const name of rawNames) {
    if (!allowed.includes(name)) {
      throw new Error(`Unexpected raw evaluation file for the declared runtime scope: ${name}`)
    }
  }

  const records = await readRuntimeRecords(runtimes)
  const repeated = await repeatedRecords(runtimes)

  validateRawRecords(records, runtimes)

  if (repeated.length > 0) {
    validateRawRecords(repeated, runtimes)
  }

  const claims = { accuracy: generateAccuracyClaims(records), timing: generateClaims(records, repeated) }
  const report = renderEvaluationReport(records, claims, gaps)

  await writeFile(resolve(OUTPUT_ROOT, 'claims.json'), stableJson(claims))
  await writeFile(resolve(OUTPUT_ROOT, 'report.md'), report)
  const files: Record<string, string> = {}

  for (const name of rawNames) {
    files[`raw/${name}`] = await sha256(await readFile(resolve(RAW_ROOT, name)))
  }

  files['claims.json'] = await sha256(stableJson(claims))
  files['report.md'] = await sha256(report)
  await writeFile(resolve(OUTPUT_ROOT, 'manifest.json'), stableJson(await createManifest(files, records, gaps)))
}

export async function verifyEvaluationReport(): Promise<void> {
  const records = await readRuntimeRecords(RUNTIMES)
  const repeated = await repeatedRecords(RUNTIMES)

  validateRawRecords(records, RUNTIMES)

  if (repeated.length > 0) {
    validateRawRecords(repeated, RUNTIMES)
  }

  const claims = { accuracy: generateAccuracyClaims(records), timing: generateClaims(records, repeated) }
  const report = renderEvaluationReport(records, claims)
  const retainedClaims = await readFile(resolve(OUTPUT_ROOT, 'claims.json'))
  const retainedReport = await readFile(resolve(OUTPUT_ROOT, 'report.md'))

  if (retainedClaims !== stableJson(claims)) {
    throw new Error('claims.json does not regenerate from admitted raw records')
  }

  if (retainedReport !== report) {
    throw new Error('report.md does not regenerate from admitted raw records')
  }

  const manifest = JSON.parse(await readFile(resolve(OUTPUT_ROOT, 'manifest.json'))) as EvaluationManifest

  assertRawEvaluationFileInventory(manifest.files, await jsonFileNames(RAW_ROOT))

  for (const [name, digest] of Object.entries(manifest.files)) {
    if ((await sha256(await readFile(resolve(OUTPUT_ROOT, name)))) !== digest) {
      throw new Error(`Digest mismatch for ${name}`)
    }
  }

  const expectedManifest = await createManifest(manifest.files, records, [])

  if (stableJson(manifest) !== stableJson(expectedManifest)) {
    throw new Error('manifest.json does not regenerate exactly')
  }
}

export function assertRawEvaluationFileInventory(
  files: Readonly<Record<string, string>>,
  rawNames: readonly string[],
): void {
  const expected = new Set(
    Object.keys(files)
      .filter((name) => name.startsWith('raw/') && name.endsWith('.json'))
      .map((name) => name.slice('raw/'.length)),
  )
  const actual = new Set(rawNames.filter((name) => name.endsWith('.json')))
  const unexpected = [...actual].filter((name) => !expected.has(name)).toSorted()

  if (unexpected.length > 0) {
    throw new Error(`Unexpected raw evaluation files: ${unexpected.join(', ')}`)
  }

  const missing = [...expected].filter((name) => !actual.has(name)).toSorted()

  if (missing.length > 0) {
    throw new Error(`Missing raw evaluation files: ${missing.join(', ')}`)
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { verify: { type: 'boolean' }, 'webview-unavailable': { type: 'string' } },
  })
  const reason = values['webview-unavailable']?.trim()

  if (values.verify) {
    if (reason !== undefined) {
      throw new Error('Evaluation verification requires both Bun and Bun.WebView')
    }

    await verifyEvaluationReport()
  } else {
    if (reason === '') {
      throw new Error('Provide a reason why Bun.WebView is unavailable')
    }

    await writeEvaluationReport(reason === undefined ? [] : [{ runtime: 'webview', reason }])
  }
}

if (import.meta.main) {
  await main()
}

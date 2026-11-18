import { readdir, readFile as readTextFile, writeFile as writeTextFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { EVALUATION_CASES } from './cases.ts'
import type { EvaluationClaim, EvaluationRawRecord } from './protocol.ts'
import {
  EVALUATION_MATERIALITY_FLOOR,
  EVALUATION_OUTPUT_RELATIVE,
  EVALUATION_REPEATABILITY_FLOOR,
  EVALUATION_SCHEMA_VERSION,
  EVALUATION_SOURCE_REVISION,
  stableJson,
} from './protocol.ts'

// Bun.fileURLToPath strips a directory URL's trailing slash; Node's fileURLToPath
// keeps it. Normalize to the slash-less directory form on both runtimes.
const REPOSITORY_ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/+$/, '')
const OUTPUT_ROOT = `${REPOSITORY_ROOT}/${EVALUATION_OUTPUT_RELATIVE}`
const RAW_ROOT = `${OUTPUT_ROOT}/raw`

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
  readonly schemaVersion: 1
  readonly package: '@knotkit/scalar-sketch'
  readonly packageVersion: '0.1.0'
  readonly sourceRevision: string
  readonly gitHead: 'a00de56824be0113795118938de9ba6e7461c873'
  readonly workingTree: 'uncommitted feature implementation'
  readonly sourceConfigSha256: string
  readonly harnessSha256: string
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
  readonly environments: readonly EvaluationRawRecord['environment'][]
  readonly files: Readonly<Record<string, string>>
  readonly lockfileSha256: string
  readonly runtimeFixtureSha256: string
}

interface WorkspacePackageManifest {
  readonly name?: unknown
  readonly dependencies?: unknown
}

interface WorkspacePackage {
  readonly root: string
  readonly manifest: WorkspacePackageManifest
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
        : `Knotkit win: @knotkit/scalar-sketch was materially faster for this pinned ${knotkit.operation} case.`,
    })
  }
  return claims.toSorted((left, right) => left.id.localeCompare(right.id))
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : 'unavailable'
}

export function renderEvaluationReport(
  records: readonly EvaluationRawRecord[],
  claims: readonly EvaluationClaim[],
): string {
  const primary = sortedRecords(records)
  const lines = [
    '# `@knotkit/scalar-sketch` 0.1.0 evaluation',
    '',
    `Source revision: \`${EVALUATION_SOURCE_REVISION}\` (uncommitted feature tree based on \`a00de56824be\`; suffix is the evaluated source/config digest prefix).`,
    '',
    'This report retains measured wins, losses, and crossovers. It makes no universal or fastest claim: the source tree is not a published revision, MinHash has no qualifying matched baseline, and timing applies only to the pinned environments and workloads.',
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
  ]
  for (const record of primary.filter((candidate) => candidate.admitted)) {
    lines.push(
      `| ${record.caseId} | ${record.runtime} | ${record.implementation} | ${record.operation} | ${formatNumber(record.median)} | ${formatNumber(record.uncertainty.value)} | ${formatNumber(record.accuracy.observed)} | ${record.memory.typedStateBytes} | ${record.memory.serializedBytes} | ${record.memory.bundleBytes} |`,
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
    'mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate',
    'mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate:verify',
    'mise exec -- bun --bun run --filter @knotkit/scalar-sketch evaluate:repeat',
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

function workspaceDependencyNames(manifest: WorkspacePackageManifest): string[] {
  if (
    manifest.dependencies === null ||
    typeof manifest.dependencies !== 'object' ||
    Array.isArray(manifest.dependencies)
  ) {
    return []
  }

  return Object.entries(manifest.dependencies)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].startsWith('workspace:'))
    .map(([name]) => name)
}

async function workspacePackages(): Promise<ReadonlyMap<string, WorkspacePackage>> {
  const packagesRoot = resolve(REPOSITORY_ROOT, 'packages')
  const packages = new Map<string, WorkspacePackage>()

  for (const entry of await readdir(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue
    }
    const root = resolve(packagesRoot, entry.name)
    const manifestSource = await readFile(resolve(root, 'package.json'))
    const manifest = JSON.parse(manifestSource) as WorkspacePackageManifest
    if (typeof manifest.name === 'string') {
      packages.set(manifest.name, { root, manifest })
    }
  }

  return packages
}

async function workspaceDependencyClosure(packageRoot: string): Promise<WorkspacePackage[]> {
  const packages = await workspacePackages()
  const rootManifest = JSON.parse(await readFile(resolve(packageRoot, 'package.json'))) as WorkspacePackageManifest
  const pending = workspaceDependencyNames(rootManifest)
  const visited = new Set<string>()
  const dependencies: WorkspacePackage[] = []

  while (pending.length > 0) {
    const name = pending.pop()
    if (name === undefined || visited.has(name)) {
      continue
    }
    visited.add(name)

    const dependency = packages.get(name)
    if (dependency === undefined) {
      throw new Error(`Cannot resolve workspace dependency ${name}`)
    }
    dependencies.push(dependency)
    pending.push(...workspaceDependencyNames(dependency.manifest))
  }

  return dependencies
}

export async function sourceConfigFiles(): Promise<string[]> {
  const packageRoot = resolve(REPOSITORY_ROOT, 'packages/scalar-sketch')
  const sourceRoot = resolve(packageRoot, 'src')
  const source = await recursiveTypeScriptFiles(sourceRoot)
  const dependencies = await workspaceDependencyClosure(packageRoot)
  const dependencySources = await Promise.all(
    dependencies.map(async (dependency) => [
      ...(await recursiveTypeScriptFiles(resolve(dependency.root, 'src'))),
      resolve(dependency.root, 'package.json'),
    ]),
  )
  return [
    ...source,
    ...dependencySources.flat(),
    resolve(packageRoot, 'package.json'),
    resolve(packageRoot, 'tsconfig.json'),
    resolve(packageRoot, 'tsconfig.build.json'),
    resolve(packageRoot, 'tsdown.config.mts'),
    resolve(packageRoot, 'vitest.config.ts'),
    resolve(packageRoot, '__tests__/runtime/webview.test.ts'),
    resolve(packageRoot, '__tests__/runtime/webview-page.ts'),
    resolve(packageRoot, '__tests__/runtime/webview.d.ts'),
    resolve(packageRoot, 'evaluation/webview.ts'),
    resolve(packageRoot, 'evaluation/webview-page.ts'),
    resolve(packageRoot, 'evaluation/webview.d.ts'),
  ]
}

async function harnessFiles(): Promise<string[]> {
  const packageRoot = resolve(REPOSITORY_ROOT, 'packages/scalar-sketch')
  const evaluationRoot = resolve(packageRoot, 'evaluation')
  const evaluation = await recursiveTypeScriptFiles(evaluationRoot)
  const benches = await recursiveTypeScriptFiles(resolve(packageRoot, '__tests__/bench'))
  return [...evaluation, ...benches, resolve(packageRoot, '__tests__/unit/evaluation.test.ts')]
}

function validateRawRecords(records: readonly EvaluationRawRecord[]): void {
  for (const record of records) {
    if (record.schemaVersion !== EVALUATION_SCHEMA_VERSION) {
      throw new Error('Unsupported raw evaluation schema')
    }
    if (record.samples.length !== 7 || record.samples.some((sample) => !Number.isFinite(sample) || sample < 0)) {
      throw new Error(`Invalid timing samples for ${record.caseId}/${record.runtime}/${record.operation}`)
    }
    if (!EVALUATION_CASES.some((evaluationCase) => evaluationCase.id === record.caseId)) {
      throw new Error(`Unknown evaluation case ${record.caseId}`)
    }
  }
  for (const evaluationCase of EVALUATION_CASES) {
    for (const runtime of evaluationCase.runtimeCoverage) {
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

async function primaryRecords(): Promise<EvaluationRawRecord[]> {
  return [...(await readRaw('bun.json')), ...(await readRaw('webview.json'))]
}

async function repeatedRecords(): Promise<EvaluationRawRecord[]> {
  try {
    return [...(await readRaw('repeat-bun.json')), ...(await readRaw('repeat-webview.json'))]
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
): Promise<EvaluationManifest> {
  const environments = [...new Map(records.map((record) => [record.runtime, record.environment])).values()]
  const sourceConfigSha256 = await treeDigest(await sourceConfigFiles())
  return {
    schemaVersion: 1,
    package: '@knotkit/scalar-sketch',
    packageVersion: '0.1.0',
    sourceRevision: EVALUATION_SOURCE_REVISION,
    gitHead: 'a00de56824be0113795118938de9ba6e7461c873',
    workingTree: 'uncommitted feature implementation',
    sourceConfigSha256,
    harnessSha256: await treeDigest(await harnessFiles()),
    protocol: {
      warmups: 10,
      measuredRepetitions: 7,
      invocationsPerSample: '64 for batched update/query, 512 for scalar operations, and 16 for MinHash construction',
      isolation: 'fresh process or page per runtime pass',
      contenderOrder: 'seeded xorshift32 permutation by case index',
      invalidRunRules: [
        'accuracy or deterministic correctness admission fails',
        'hash cost or timed boundary differs',
        'sample is non-finite or negative',
        'Bun.WebView main-thread workload exceeds its case budget',
      ],
      materialityFloor: 0.1,
      repeatabilityFloor: 0.35,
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

export async function writeEvaluationReport(): Promise<void> {
  const records = await primaryRecords()
  const repeated = await repeatedRecords()
  validateRawRecords(records)
  if (repeated.length > 0) {
    validateRawRecords(repeated)
  }
  const claims = generateClaims(records, repeated)
  const report = renderEvaluationReport(records, claims)
  await writeFile(resolve(OUTPUT_ROOT, 'claims.json'), stableJson(claims))
  await writeFile(resolve(OUTPUT_ROOT, 'report.md'), report)
  const rawNames = (await jsonFileNames(RAW_ROOT)).toSorted()
  const files: Record<string, string> = {}
  for (const name of rawNames) {
    files[`raw/${name}`] = await sha256(await readFile(resolve(RAW_ROOT, name)))
  }
  files['claims.json'] = await sha256(stableJson(claims))
  files['report.md'] = await sha256(report)
  await writeFile(resolve(OUTPUT_ROOT, 'manifest.json'), stableJson(await createManifest(files, records)))
}

export async function verifyEvaluationReport(): Promise<void> {
  const records = await primaryRecords()
  const repeated = await repeatedRecords()
  validateRawRecords(records)
  if (repeated.length > 0) {
    validateRawRecords(repeated)
  }
  const claims = generateClaims(records, repeated)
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
  const expectedManifest = await createManifest(manifest.files, records)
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
  if (process.argv.includes('--verify')) {
    await verifyEvaluationReport()
  } else {
    await writeEvaluationReport()
  }
}

if (import.meta.main) {
  await main()
}

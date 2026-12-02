#!/usr/bin/env bun
/**
 * Build and verify the capability index.
 *
 * Tier 1 of the disclosure ladder (`contributing/design/agent-interface.md`) is one
 * machine-readable record per publishable package, and `packages/capabilities.json`
 * is their concatenation. This script is the only producer of that file, and the
 * only consumer that proves a record still describes the package beside it.
 *
 * `build` writes the index. `check` fails when any of the following is true:
 *
 * - a record is missing, or a record exists for a package that does not;
 * - a record carries an unknown or missing field;
 * - the package, version, one-liner, or layer disagree with the package itself;
 * - a factory, kind, error class, error code, or serialization pair is described
 *   but not exported, or is exported but not described;
 * - a `chooseWhen` is advice rather than a predicate, or a `notFor` entry does
 *   not route;
 * - the record is not listed in the package's `files`, or its evidence is missing or differs from the artifact;
 * - the capability index, the selection skill's preinstall routing guide, or a
 *   README module list is stale.
 *
 * Usage:
 *   bun scripts/capabilities.mjs build [--package=<name>]
 *   bun scripts/capabilities.mjs check [--package=<name>]
 *   bun scripts/capabilities.mjs publish-evaluation <repository-relative path to claims.json> [--replace-revision [<revision>]]
 */

import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod/mini'
import { domains } from './module-domains.ts'
import { isDocumentedModule } from './package-modules.ts'

const repositoryRoot = Bun.fileURLToPath(new URL('..', import.meta.url)).replace(/\/+$/, '')
const packagesRoot = `${repositoryRoot}/packages`
const indexPath = `${packagesRoot}/capabilities.json`
/** Each README with a generated module list, and how it links a module directory. */
const moduleListReadmes = [
  { path: `${repositoryRoot}/README.md`, link: (directory) => `./packages/${directory}` },
  { path: `${packagesRoot}/README.md`, link: (directory) => `./${directory}/README.md` },
]
const MODULE_LIST_START = '<!-- Generated from the capability records. Run `bun run capabilities:build` to update. -->'
const MODULE_LIST_END = '<!-- End of generated module list. -->'
const skillRoutingPath = `${repositoryRoot}/skills/knotkit-select/references/routing.md`

const SCHEMA_VERSION = 1

/** The layer tower in `contributing/design/agent-interface.md`, kept in one place so an unplaced package fails. */
const EXPECTED_LAYER = {
  'knotkit/errors': 'substrate',
  'knotkit/prng': 'substrate',
  'knotkit/hash': 'substrate',
  'knotkit/wire': 'substrate',
  'knotkit/testing': 'substrate',
  'knotkit/bitset': 'structure',
  'knotkit/cas': 'policy',
  'knotkit/cache': 'structure',
  'knotkit/deque': 'structure',
  'knotkit/heap': 'structure',
  'knotkit/sorted-merge': 'structure',
  'knotkit/inverted-index': 'structure',
  'knotkit/prefix-index': 'structure',
  'knotkit/term-index': 'structure',
  'knotkit/frequency-table': 'structure',
  'knotkit/ordered-map': 'structure',
  'knotkit/disjoint-set': 'structure',
  'knotkit/e-graph': 'structure',
  'knotkit/graph': 'structure',
  'knotkit/trie': 'structure',
  'knotkit/snapshot-set': 'structure',
  'knotkit/sorted-block': 'structure',
  'knotkit/static-filter': 'structure',
  'knotkit/interval-index': 'structure',
  'knotkit/rate-limit': 'structure',
  'knotkit/scalar-sketch': 'structure',
  'knotkit/sampling': 'policy',
  'knotkit/evolution': 'policy',
  'knotkit/fixpoint': 'policy',
  'knotkit/combinatorics': 'substrate',
  'knotkit/key-encoding': 'substrate',
  'knotkit/distance': 'policy',
  'knotkit/distribution': 'policy',
  'knotkit/hypothesis-test': 'policy',
}

const LAYERS = ['vocabulary', 'substrate', 'structure', 'policy']

/**
 * Words the schema bans in `chooseWhen`, because advice is not checkable by the
 * agent holding the caller's numbers.
 */
const ADVICE_WORDS = ['prefer', 'consider', 'usually', 'generally', 'probably', 'might be better']

/** A `notFor.use` that does not route anywhere, so the record would answer "no". */
const DEAD_ENDS = ['nothing', 'none', 'n/a', 'na', 'not applicable', 'no']

/** The package whose main entrypoint is itself the wire format; every other package serializes through `./wire`. */
const WIRE_PACKAGE = 'knotkit/wire'
const EVALUATION_KEYS = ['sourceRevision', 'harnessSha256', 'runtimes', 'scope', 'measurements']
const EVALUATION_SCOPE_KEYS = [
  'dataset',
  'seed',
  'inputSize',
  'batchSize',
  'scalarKinds',
  'accuracyRepetitions',
  'measuredRepetitions',
  'aggregation',
]
const EVALUATION_RUNTIME_KEYS = ['runtime', 'environment']
const EVALUATION_ENVIRONMENT_KEYS = [
  'os',
  'cpu',
  'logicalCores',
  'memoryBytes',
  'powerPolicy',
  'runtimeVersion',
  'engine',
]
const EVALUATION_MEASUREMENT_KEYS = [
  'family',
  'runtime',
  'metric',
  'targetMaximum',
  'measured',
  'sampleSize',
  'configuration',
  'workload',
  'artifact',
]
const EVALUATION_METRICS = ['false-positive-rate', 'relative-error', 'normalized-overestimate', 'absolute-error']
const BLOOM_COUNT_KEYS = ['falsePositives', 'absentQueries']
const LEGACY_EVALUATION_AGGREGATION = 'maximum-across-scalar-kinds'
const REPEATED_EVALUATION_AGGREGATION = 'maximum-across-repetitions-overlaps-and-scalar-kinds'
const REPEATED_EVALUATION_KEYS = ['repetitions', 'median', 'worstRepetition']
const MINHASH_JACCARD_RATIOS = [0.25, 0.5, 0.75]
const EVALUATION_REVISION = /^[0-9a-f]{7,64}$/
const EVALUATION_ARTIFACT_PATH = /^evidence\/evaluations\/(?:[a-zA-Z0-9][a-zA-Z0-9._-]*\/)+claims\.json$/

const args = process.argv.slice(2)
const command = args.find((argument) => !argument.startsWith('-'))
const packageFilter = args.find((argument) => argument.startsWith('--package='))?.slice('--package='.length)

if (command !== 'build' && command !== 'check' && command !== 'publish-evaluation') {
  console.error('usage: bun scripts/capabilities.mjs <build|check|publish-evaluation>')
  process.exit(2)
}

const problems = []

function problem(message) {
  problems.push(message)
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function difference(actual, expected) {
  return actual.filter((item) => !expected.includes(item))
}

async function readJson(path) {
  return Bun.file(path).json()
}

/**
 * The modules of the one published package, read off its export map. Each is
 * viewed as the address a caller imports (`knotkit/<name>`) and the pair of
 * entrypoints built for it, so a record is checked against what a caller gets.
 */
async function listPackages() {
  const manifest = await readJson(`${packagesRoot}/package.json`)
  const modules = []

  for (const subpath of Object.keys(manifest.exports).toSorted()) {
    const directory = subpath.slice('./'.length)

    if (directory.includes('/') || directory.includes('.')) {
      continue
    }

    modules.push({
      directory,
      path: packagesRoot,
      recordPath: `${packagesRoot}/${directory}/knotkit.capability.json`,
      manifest: {
        name: `${manifest.name}/${directory}`,
        version: manifest.version,
        private: manifest.private,
        files: manifest.files,
        exports: { '.': manifest.exports[subpath], './wire': manifest.exports[`${subpath}/wire`] },
      },
    })
  }

  return modules
}

/** The runtime surface a record is checked against: the built entrypoint, not the sources. */
async function loadSurface(workspace, subpath = '.') {
  const entry = workspace.manifest.exports?.[subpath]
  const buildPath = entry?.import ?? entry?.default

  if (typeof buildPath !== 'string') {
    throw new Error(`${workspace.manifest.name} has no built ESM entrypoint for "${subpath}" in its export map`)
  }

  const module = await import(Bun.pathToFileURL(`${workspace.path}/${buildPath}`).href)

  return module
}

/**
 * A class has a non-writable `prototype`; an arrow-function guard named
 * `isParseError` does not. Ending in `Error` is not enough to be a class.
 */
function isClassFunction(value) {
  if (typeof value !== 'function') {
    return false
  }

  const descriptor = Object.getOwnPropertyDescriptor(value, 'prototype')

  return descriptor !== undefined && descriptor.writable === false
}

/**
 * Exported functions the record does not have to enumerate: guards, codecs,
 * serialization pairs, wire field primitives, injected comparators, and error
 * classes are described by the fields that exist for them, not as factories.
 */
const NOT_A_FACTORY = [
  /^is[A-Z]/,
  /^assert[A-Z]/,
  /^fail[A-Z]/,
  /^serialize/,
  /^deserialize/,
  /^encode/,
  /^decode/,
  /^read[A-Z]/,
  /^write[A-Z]/,
  /Codec$/,
  /Order$/,
  /Error$/,
  /^wireFailureFactories$/,
]

function isFactoryShaped(name) {
  return !NOT_A_FACTORY.some((pattern) => pattern.test(name))
}

function semverParts(value) {
  return String(value)
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
}

/** A MAJOR.MINOR.PATCH comparison good enough to keep `since` from running ahead of the manifest. */
function isVersionAtMost(candidate, limit) {
  const [candidateMajor, candidateMinor, candidatePatch] = semverParts(candidate)
  const [limitMajor, limitMinor, limitPatch] = semverParts(limit)

  if (candidateMajor !== limitMajor) {
    return candidateMajor < limitMajor
  }

  if (candidateMinor !== limitMinor) {
    return candidateMinor < limitMinor
  }

  return candidatePatch <= limitPatch
}

function exportedNames(surface) {
  return Object.keys(surface).filter((name) => surface[name] !== undefined)
}

function assertKeys(record, expected, label) {
  for (const key of Object.keys(record)) {
    if (!expected.includes(key)) {
      problem(`${label}: unknown field "${key}"`)
    }
  }
}

function requireKeys(record, required, label) {
  for (const key of required) {
    if (!(key in record)) {
      problem(`${label}: missing field "${key}"`)
    }
  }
}

function requireString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    problem(`${label}: expected a non-empty string`)
  }
}

function requireStringArray(value, label, { min = 0 } = {}) {
  if (!Array.isArray(value)) {
    problem(`${label}: expected an array`)
    return
  }

  if (value.length < min) {
    problem(`${label}: expected at least ${min} entries, found ${value.length}`)
  }

  for (const [index, item] of value.entries()) {
    requireString(item, `${label}[${index}]`)
  }
}

function requirePositiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 1) {
    problem(`${label}: expected a positive safe integer`)
  }
}

function validateEvaluationScope(scope, label) {
  if (!isPlainObject(scope)) {
    problem(`${label}: expected an object`)
    return
  }

  assertKeys(scope, EVALUATION_SCOPE_KEYS, label)
  requireKeys(scope, EVALUATION_SCOPE_KEYS, label)
  requireString(scope.dataset, `${label}.dataset`)
  requireString(scope.seed, `${label}.seed`)

  for (const key of ['inputSize', 'batchSize', 'accuracyRepetitions', 'measuredRepetitions']) {
    requirePositiveInteger(scope[key], `${label}.${key}`)
  }

  requireStringArray(scope.scalarKinds, `${label}.scalarKinds`, { min: 1 })

  if (scope.aggregation === LEGACY_EVALUATION_AGGREGATION) {
    if (scope.accuracyRepetitions !== 1) {
      problem(`${label}.accuracyRepetitions: expected 1 for the legacy aggregation`)
    }
  } else if (scope.aggregation === REPEATED_EVALUATION_AGGREGATION) {
    if (scope.accuracyRepetitions !== 32) {
      problem(`${label}.accuracyRepetitions: expected 32 for repeated accuracy`)
    }
  } else {
    problem(`${label}.aggregation: unsupported accuracy aggregation`)
  }
}

function validateEvaluationRuntimes(entries, label) {
  const runtimes = new Set()

  if (!Array.isArray(entries) || entries.length === 0) {
    problem(`${label}: expected a non-empty array`)
    return runtimes
  }

  for (const [index, entry] of entries.entries()) {
    const entryLabel = `${label}[${index}]`

    if (!isPlainObject(entry)) {
      problem(`${entryLabel}: expected an object`)
      continue
    }

    assertKeys(entry, EVALUATION_RUNTIME_KEYS, entryLabel)
    requireKeys(entry, EVALUATION_RUNTIME_KEYS, entryLabel)
    requireString(entry.runtime, `${entryLabel}.runtime`)

    if (runtimes.has(entry.runtime)) {
      problem(`${entryLabel}.runtime: duplicate runtime "${entry.runtime}"`)
    }

    runtimes.add(entry.runtime)
    const { environment } = entry
    const environmentLabel = `${entryLabel}.environment`

    if (!isPlainObject(environment)) {
      problem(`${environmentLabel}: expected an object`)
      continue
    }

    assertKeys(environment, [...EVALUATION_ENVIRONMENT_KEYS, 'runtimeVersionSource'], environmentLabel)
    requireKeys(environment, EVALUATION_ENVIRONMENT_KEYS, environmentLabel)

    for (const key of ['os', 'cpu', 'powerPolicy', 'runtimeVersion', 'engine']) {
      requireString(environment[key], `${environmentLabel}.${key}`)
    }

    requirePositiveInteger(environment.logicalCores, `${environmentLabel}.logicalCores`)

    if (environment.memoryBytes !== null) {
      requirePositiveInteger(environment.memoryBytes, `${environmentLabel}.memoryBytes`)
    }

    if (environment.runtimeVersionSource !== undefined && environment.runtimeVersionSource !== 'user-agent') {
      problem(`${environmentLabel}.runtimeVersionSource: expected "user-agent"`)
    }
  }

  return runtimes
}

function validateMinHashOverlaps(overlaps, inputSize, label) {
  if (!Array.isArray(overlaps) || overlaps.length !== MINHASH_JACCARD_RATIOS.length) {
    problem(`${label}: expected three MinHash overlap definitions`)
    return
  }

  const keys = ['leftSize', 'rightSize', 'shared', 'jaccard']

  for (const [index, overlap] of overlaps.entries()) {
    const entryLabel = `${label}[${index}]`

    if (!isPlainObject(overlap)) {
      problem(`${entryLabel}: expected an object`)
      continue
    }

    assertKeys(overlap, keys, entryLabel)
    requireKeys(overlap, keys, entryLabel)
    const { leftSize, rightSize, shared, jaccard } = overlap

    requirePositiveInteger(leftSize, `${entryLabel}.leftSize`)
    requirePositiveInteger(rightSize, `${entryLabel}.rightSize`)
    requirePositiveInteger(shared, `${entryLabel}.shared`)
    const union = leftSize + rightSize - shared

    if (shared > Math.min(leftSize, rightSize) || union !== inputSize) {
      problem(`${entryLabel}: set sizes and intersection must describe one input window`)
    }

    if (jaccard !== MINHASH_JACCARD_RATIOS[index] || jaccard !== shared / union) {
      problem(`${entryLabel}.jaccard: expected the exact Jaccard ratio ${MINHASH_JACCARD_RATIOS[index]}`)
    }
  }
}

function validateRepeatedEvaluationSample(measurement, scope, label) {
  const { repetitions, median, measured, worstRepetition, overlaps, sampleSize } = measurement
  const minhash = measurement.family === 'minhash'

  if (repetitions !== scope.accuracyRepetitions) {
    problem(`${label}.repetitions: must equal scope.accuracyRepetitions`)
  }

  if (!Number.isFinite(median) || median < 0 || median > measured) {
    problem(`${label}.median: expected a finite nonnegative value at most the maximum`)
  }

  if (minhash) {
    validateMinHashOverlaps(overlaps, scope.inputSize, `${label}.overlaps`)
  }

  const observationsPerRepetition = minhash
    ? MINHASH_JACCARD_RATIOS.length
    : measurement.metric === 'false-positive-rate'
      ? measurement.absentQueries
      : measurement.metric === 'normalized-overestimate'
        ? scope.batchSize
        : 1

  if (sampleSize !== repetitions * observationsPerRepetition) {
    problem(`${label}.sampleSize: must equal the repetitions times the number of queries or estimates per repetition`)
  }

  const worstLabel = `${label}.worstRepetition`

  if (!isPlainObject(worstRepetition)) {
    problem(`${worstLabel}: expected an object`)
    return
  }

  const keys = ['scalarKind', 'index', 'offset', ...(minhash ? ['overlap'] : [])]

  assertKeys(worstRepetition, keys, worstLabel)
  requireKeys(worstRepetition, keys, worstLabel)
  const { scalarKind, index, offset, overlap } = worstRepetition

  if (!Array.isArray(scope.scalarKinds) || !scope.scalarKinds.includes(scalarKind)) {
    problem(`${worstLabel}.scalarKind: expected a measured scalar kind`)
  }

  if (!Number.isSafeInteger(index) || index < 0 || index >= repetitions) {
    problem(`${worstLabel}.index: expected a zero-based repetition index`)
  }

  if (!Number.isSafeInteger(offset) || offset !== index * scope.inputSize) {
    problem(`${worstLabel}.offset: must equal index times scope.inputSize`)
  }

  if (minhash && !MINHASH_JACCARD_RATIOS.includes(overlap)) {
    problem(`${worstLabel}.overlap: expected a measured MinHash Jaccard ratio`)
  }
}

function validateEvaluationSample(measurement, scope, label) {
  const repeated = scope?.aggregation === REPEATED_EVALUATION_AGGREGATION

  if (measurement.metric === 'false-positive-rate') {
    const { falsePositives, absentQueries, measured, sampleSize } = measurement

    requireKeys(measurement, BLOOM_COUNT_KEYS, label)
    requirePositiveInteger(absentQueries, `${label}.absentQueries`)

    if (!Number.isSafeInteger(falsePositives) || falsePositives < 0 || falsePositives > absentQueries) {
      problem(`${label}.falsePositives: expected an integer from zero through absentQueries`)
    }

    if ((!repeated && sampleSize !== absentQueries) || measured !== falsePositives / absentQueries) {
      problem(`${label}: sampleSize and measured must agree with the false-positive counts`)
    }
  }

  if (repeated) {
    validateRepeatedEvaluationSample(measurement, scope, label)
  } else if (measurement.sampleSize === 1 && measurement.observation !== 'single-sample') {
    problem(`${label}.observation: expected "single-sample"`)
  }
}

function evaluationPair({ family, runtime }) {
  return `${family}/${runtime}`
}

function validateEvaluationMeasurements(measurements, runtimes, scope, label) {
  if (!Array.isArray(measurements) || measurements.length === 0) {
    problem(`${label}: expected a non-empty array`)
    return
  }

  const measuredRuntimes = new Set()
  const familyRuntimes = new Set()
  const repeated = scope?.aggregation === REPEATED_EVALUATION_AGGREGATION

  for (const [index, measurement] of measurements.entries()) {
    const entryLabel = `${label}[${index}]`

    if (!isPlainObject(measurement)) {
      problem(`${entryLabel}: expected an object`)
      continue
    }

    const sampleKeys = measurement.metric === 'false-positive-rate' ? BLOOM_COUNT_KEYS : []
    const requiredKeys = repeated
      ? [
          ...EVALUATION_MEASUREMENT_KEYS,
          ...REPEATED_EVALUATION_KEYS,
          ...(measurement.family === 'minhash' ? ['overlaps'] : []),
        ]
      : EVALUATION_MEASUREMENT_KEYS
    const observationKeys = !repeated && measurement.sampleSize === 1 ? ['observation'] : []

    assertKeys(measurement, [...requiredKeys, ...sampleKeys, ...observationKeys], entryLabel)
    requireKeys(measurement, requiredKeys, entryLabel)

    for (const key of ['family', 'runtime', 'configuration', 'workload']) {
      requireString(measurement[key], `${entryLabel}.${key}`)
    }

    if (typeof measurement.artifact !== 'string' || !EVALUATION_ARTIFACT_PATH.test(measurement.artifact)) {
      problem(`${entryLabel}.artifact: expected a repository-relative claims.json path under evidence/evaluations/`)
    }

    if (!runtimes.has(measurement.runtime)) {
      problem(`${entryLabel}.runtime: expected a declared measured runtime`)
    }

    measuredRuntimes.add(measurement.runtime)
    const familyRuntime = evaluationPair(measurement)

    if (familyRuntimes.has(familyRuntime)) {
      problem(`${entryLabel}: duplicate family and runtime "${familyRuntime}"`)
    }

    familyRuntimes.add(familyRuntime)

    if (!EVALUATION_METRICS.includes(measurement.metric)) {
      problem(`${entryLabel}.metric: expected one of ${EVALUATION_METRICS.join(', ')}`)
    }

    const maximum = measurement.metric === 'false-positive-rate' ? 1 : Number.POSITIVE_INFINITY

    for (const key of ['targetMaximum', 'measured']) {
      if (!Number.isFinite(measurement[key]) || measurement[key] < 0 || measurement[key] > maximum) {
        const range = maximum === 1 ? 'a number in [0, 1]' : 'a finite nonnegative number'

        problem(`${entryLabel}.${key}: expected ${range}`)
      }
    }

    requirePositiveInteger(measurement.sampleSize, `${entryLabel}.sampleSize`)
    validateEvaluationSample(measurement, scope, entryLabel)
  }

  for (const runtime of runtimes) {
    if (!measuredRuntimes.has(runtime)) {
      problem(`${label}: missing measurements for runtime "${runtime}"`)
    }
  }
}

function validateEvaluationShape(evaluations, label) {
  if (evaluations === null) {
    return
  }

  if (!isPlainObject(evaluations)) {
    problem(`${label}: expected an object or null`)
    return
  }

  assertKeys(evaluations, EVALUATION_KEYS, label)
  requireKeys(evaluations, EVALUATION_KEYS, label)

  if (typeof evaluations.sourceRevision !== 'string' || !EVALUATION_REVISION.test(evaluations.sourceRevision)) {
    problem(`${label}.sourceRevision: expected a Git commit hash`)
  }

  if (typeof evaluations.harnessSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(evaluations.harnessSha256)) {
    problem(`${label}.harnessSha256: expected a lowercase SHA-256 hex digest`)
  }

  const runtimes = validateEvaluationRuntimes(evaluations.runtimes, `${label}.runtimes`)

  validateEvaluationScope(evaluations.scope, `${label}.scope`)
  validateEvaluationMeasurements(evaluations.measurements, runtimes, evaluations.scope, `${label}.measurements`)
}

function evaluationRuntimeFromManifest(entry, artifact) {
  const { runtime, environment } = entry

  if (runtime !== 'webview' || environment.engine !== environment.runtimeVersion) {
    return entry
  }

  const version = /(?:^|\s)AppleWebKit\/(\d+(?:\.\d+)*)(?=\s|$)/.exec(environment.runtimeVersion)?.[1]

  if (version === undefined) {
    throw new Error(`${artifact}: cannot read an AppleWebKit version from the WebView user agent`)
  }

  return {
    runtime,
    environment: { ...environment, runtimeVersion: version, engine: 'WebKit', runtimeVersionSource: 'user-agent' },
  }
}

/** Project the retained claims and the adjoining manifest onto the capability schema. */
async function evaluationFromArtifact(record, artifact, { replaceRevision = false, replacementRevision } = {}) {
  if (typeof artifact !== 'string' || !EVALUATION_ARTIFACT_PATH.test(artifact)) {
    throw new Error('Expected a repository-relative claims.json path under evidence/evaluations/')
  }

  const pathRevision = artifact.split('/').at(-2)
  const expectedRevision =
    (replaceRevision ? replacementRevision : record.evidence.evaluations?.sourceRevision) ?? pathRevision

  if (!EVALUATION_REVISION.test(pathRevision) || pathRevision !== expectedRevision) {
    throw new Error(`${artifact}: revision segment must match record sourceRevision "${expectedRevision}"`)
  }

  const claimsPath = `${repositoryRoot}/${artifact}`
  const manifestPath = `${claimsPath.slice(0, -'claims.json'.length)}manifest.json`

  for (const file of [claimsPath, manifestPath]) {
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`${file}: evaluation artifact is missing`)
    }
  }

  const manifest = await readJson(manifestPath)

  if (manifest.sourceRevision !== expectedRevision) {
    throw new Error(
      `${artifact}: manifest sourceRevision "${manifest.sourceRevision}" must match "${expectedRevision}"`,
    )
  }

  if (manifest.package !== record.module || manifest.workingTree !== 'clean') {
    throw new Error(`${artifact}: expected a clean evaluation for ${record.module}`)
  }

  const { schemaVersion } = manifest
  const aggregation = schemaVersion === 3 ? REPEATED_EVALUATION_AGGREGATION : LEGACY_EVALUATION_AGGREGATION

  if (![2, 3].includes(schemaVersion) || manifest.scope?.aggregation !== aggregation) {
    throw new Error(`${artifact}: evaluation schema version and aggregation disagree`)
  }

  const claimsText = await Bun.file(claimsPath).text()
  const claimsDigest = new Bun.CryptoHasher('sha256').update(claimsText).digest('hex')

  if (claimsDigest !== manifest.files?.['claims.json']) {
    throw new Error(`${artifact}: claims.json digest disagrees with manifest.json`)
  }

  const { accuracy } = JSON.parse(claimsText)

  if (!Array.isArray(accuracy) || !Array.isArray(manifest.environments)) {
    throw new Error(`${artifact}: expected accuracy claims and measured environments`)
  }

  const runtimes = manifest.environments.map((entry) => evaluationRuntimeFromManifest(entry, artifact))

  if (
    record.module === 'knotkit/scalar-sketch' &&
    !['bun', 'webview'].every((runtime) => runtimes.some((entry) => entry.runtime === runtime))
  ) {
    throw new Error(`${artifact}: scalar-sketch publication requires Bun and Bun.WebView`)
  }

  const namedKinds = new Set(record.kinds.map(({ value }) => value))
  const families = new Set(record.factories.map(({ kind }) => kind).filter((kind) => namedKinds.has(kind)))
  const measurements = accuracy.map(({ rawRecords: _rawRecords, ...measurement }) => {
    if (!families.has(measurement.family)) {
      throw new Error(`${artifact}: family "${measurement.family}" has no entry in the capability record`)
    }

    return { ...measurement, artifact }
  })

  for (const family of families) {
    for (const { runtime } of runtimes) {
      if (measurements.filter((row) => row.family === family && row.runtime === runtime).length !== 1) {
        throw new Error(`${artifact}: expected one claim for ${family}/${runtime}`)
      }
    }
  }

  return {
    sourceRevision: manifest.sourceRevision,
    harnessSha256: manifest.harnessSha256,
    runtimes,
    scope: { ...manifest.scope, measuredRepetitions: manifest.protocol.measuredRepetitions },
    measurements,
  }
}

async function validateEvaluationAgreement(record, label) {
  const actual = record.evidence.evaluations

  if (actual === null) {
    return
  }

  const artifact = actual.measurements[0].artifact

  if (actual.measurements.some((measurement) => measurement.artifact !== artifact)) {
    problem(`${label}: all measurements must reference the same artifact`)
    return
  }

  // Evaluation captures are local data, so a cited artifact is readable only once it is committed.
  const tracked = Bun.spawnSync({
    cmd: ['git', 'ls-files', '--error-unmatch', '--', artifact],
    cwd: repositoryRoot,
    stdout: 'ignore',
    stderr: 'ignore',
  })

  if (tracked.exitCode !== 0) {
    problem(`${label}: ${artifact} is not tracked by Git, so the record cites evidence no reader can open`)
    return
  }

  let expected

  try {
    expected = await evaluationFromArtifact(record, artifact)
  } catch (error) {
    problem(`${label}: ${error.message}`)
    return
  }

  for (const field of ['harnessSha256', 'runtimes', 'scope']) {
    if (!isDeepStrictEqual(actual[field], expected[field])) {
      problem(`${label}.${field}: disagrees with the artifact manifest`)
    }
  }

  const claims = new Map(expected.measurements.map((row) => [evaluationPair(row), row]))

  for (const measurement of actual.measurements) {
    const pair = evaluationPair(measurement)
    const claim = claims.get(pair)

    if (claim === undefined) {
      problem(`${label}: no artifact claim for ${pair}`)
      continue
    }

    const fields = new Set([...Object.keys(measurement), ...Object.keys(claim)])

    for (const field of fields) {
      if (!isDeepStrictEqual(measurement[field], claim[field])) {
        problem(`${label}: ${pair}.${field} disagrees with the artifact claim`)
      }
    }

    claims.delete(pair)
  }

  for (const pair of claims.keys()) {
    problem(`${label}: no record measurement for artifact claim ${pair}`)
  }
}

/** Marks an absent required field, so a missing key reads differently from a wrong one. */
const MISSING = '\u0000missing'

/** Wrong-typed or invalid values report `text`; an absent value reports `MISSING`. */
function shapeError(text) {
  return { error: (issue) => (issue.input === undefined ? MISSING : text) }
}

let recordSchema

/** The record schema, built on first use so a run that never parses a record never builds it. */
function getRecordSchema() {
  if (recordSchema !== undefined) {
    return recordSchema
  }

  const nonEmptyString = z
    .string(shapeError('expected a non-empty string'))
    .check(z.refine((value) => value.trim().length > 0, shapeError('expected a non-empty string')))
  const stringArray = z.array(nonEmptyString, shapeError('expected an array'))
  const present = z.custom((value) => value !== undefined, shapeError('expected a value'))
  const object = (shape) => z.strictObject(shape, shapeError('expected an object'))
  const notFor = object({
    need: nonEmptyString,
    use: nonEmptyString.check(
      z.refine((value) => !DEAD_ENDS.includes(value.trim().toLowerCase()), {
        error: (issue) => `"${issue.input}" is not a destination`,
      }),
    ),
  })
  const factory = object({
    name: nonEmptyString,
    returns: nonEmptyString,
    kind: z.optional(z.unknown()),
    summary: nonEmptyString,
    since: nonEmptyString,
    complexity: z.optional(z.nullable(z.record(z.string(), z.unknown(), shapeError('expected an object or null')))),
    mutates: z.boolean(shapeError('expected a boolean')),
    throws: stringArray,
    example: z.optional(
      object({
        file: nonEmptyString,
        expected: present,
      }),
    ),
  })
  const kind = object({
    value: nonEmptyString,
    factory: nonEmptyString,
    chooseWhen: nonEmptyString.check(
      z.superRefine((value, context) => {
        const lowered = value.toLowerCase()

        for (const word of ADVICE_WORDS) {
          if (lowered.includes(word)) {
            context.addIssue({
              message: `"${word}" is advice, not a predicate over facts the caller has`,
            })
          }
        }
      }),
    ),
    cost: nonEmptyString,
  })
  const inject = object({ what: nonEmptyString, as: nonEmptyString, from: nonEmptyString })
  const serialization = object({
    entrypoint: z.optional(z.unknown()),
    formats: stringArray,
    functions: stringArray,
    wireVersion: z
      .nullable(z.number(shapeError('expected a safe integer or null')))
      .check(
        z.refine(
          (value) => value === null || Number.isSafeInteger(value),
          shapeError('expected a safe integer or null'),
        ),
      ),
    stability: nonEmptyString,
  })

  recordSchema = object({
    module: nonEmptyString,
    layer: z.enum(LAYERS, `expected one of ${LAYERS.join(', ')}`),
    oneLiner: nonEmptyString,
    solves: stringArray.check(
      z.minLength(3, { error: (issue) => `expected at least 3 entries, found ${issue.input.length}` }),
      z.maxLength(6, {
        error: (issue) => `${issue.input.length} entries; more than six means the package is doing two jobs`,
      }),
    ),
    notFor: z
      .array(notFor, shapeError('a record with no near miss is claiming its boundary is obvious'))
      .check(z.minLength(1, 'a record with no near miss is claiming its boundary is obvious')),
    factories: z.array(factory, shapeError('expected an array')),
    kinds: z.array(kind, shapeError('expected an array')),
    injects: z.array(inject, shapeError('expected an array')),
    serialization: z.nullable(serialization),
    errors: object({ classes: stringArray, codes: stringArray }),
    evidence: object({ bench: present, evaluations: present }),
    since: nonEmptyString,
  })

  return recordSchema
}

/** Join a zod issue path onto a label: `notFor[0].use` becomes `<label>.notFor[0].use`. */
function pathLabel(label, path) {
  return path.reduce(
    (text, segment) => (typeof segment === 'number' ? `${text}[${segment}]` : `${text}.${segment}`),
    label,
  )
}

/** Report every issue zod found in the record's shape. */
function reportShapeIssues(issues, label) {
  for (const issue of issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        problem(`${pathLabel(label, issue.path)}: unknown field "${key}"`)
      }
    } else if (issue.message === MISSING) {
      problem(`${pathLabel(label, issue.path.slice(0, -1))}: missing field "${String(issue.path.at(-1))}"`)
    } else {
      problem(`${pathLabel(label, issue.path)}: ${issue.message}`)
    }
  }
}

/** Validate structure, and report whether the record is usable enough to check against a package. */
function validateRecordShape(record, label) {
  const before = problems.length
  const parsed = getRecordSchema().safeParse(record)

  if (!parsed.success) {
    reportShapeIssues(parsed.error.issues, label)
  }

  if (isPlainObject(record?.evidence) && record.evidence.evaluations !== undefined) {
    validateEvaluationShape(record.evidence.evaluations, `${label}.evidence.evaluations`)
  }

  return problems.length === before
}

/** A throw a record attributes to a sibling module, as `knotkit/<name>:<CODE>`. */
const DELEGATED_CODE = /^knotkit\/[a-z0-9-]+:[A-Z][A-Z0-9_]*$/

/**
 * Every delegate a record names must be a real module that really ships the
 * code. A signature that says `knotkit/distribution:INVALID_PARAMETER` is
 * useful only while that address resolves.
 */
function validateDelegatedThrows(records) {
  const codesByModule = new Map(records.map((record) => [record.module, new Set(record.errors?.codes ?? [])]))

  for (const record of records) {
    for (const factory of record.factories ?? []) {
      for (const code of factory.throws ?? []) {
        if (!DELEGATED_CODE.test(code)) {
          continue
        }

        const [module, delegated] = [code.slice(0, code.indexOf(':')), code.slice(code.indexOf(':') + 1)]
        const codes = codesByModule.get(module)

        if (codes === undefined) {
          problem(`${record.module}.factories.${factory.name}.throws: "${code}" names an unknown module`)
        } else if (!codes.has(delegated)) {
          problem(
            `${record.module}.factories.${factory.name}.throws: "${code}" is not in ${module}'s *_ERROR_CODES list`,
          )
        }
      }
    }
  }
}

/**
 * Every runtime name a record claims must exist, and every name the package
 * ships that the schema obliges the record to describe must be described.
 */
function validateRecordAgainstSurface(record, surface, label) {
  const names = exportedNames(surface)
  const functions = names.filter((name) => typeof surface[name] === 'function')
  const describedFactories = new Set()

  for (const factory of record.factories ?? []) {
    const isPrefix = factory.name.endsWith('*')
    const matches = isPrefix
      ? functions.filter((name) => name.startsWith(factory.name.slice(0, -1)))
      : functions.filter((name) => name === factory.name)

    if (matches.length === 0) {
      problem(`${label}.factories: "${factory.name}" is not an exported function`)
    }

    for (const match of matches) {
      describedFactories.add(match)
    }
  }

  // A kind an agent can name but not construct from is half an answer, so every
  // described kind must name a factory the package actually exports.
  for (const kind of record.kinds ?? []) {
    const factory = String(kind.factory ?? '')
    const matches = factory.endsWith('*')
      ? functions.some((name) => name.startsWith(factory.slice(0, -1)))
      : functions.includes(factory)

    if (!matches) {
      problem(`${label}.kinds: "${kind.value}" names ${factory}, which is not an exported factory`)
    }
  }

  // Every exported function a caller could call as a constructor is either
  // described, or one of the shapes whose own field describes it (a guard, a
  // codec, a serialization pair, a wire primitive, an order, an error class).
  // The exemption list is the check's only judgment; anything else that ships
  // unmentioned is a record an agent cannot construct from.
  for (const name of functions) {
    if (isFactoryShaped(name) && !describedFactories.has(name)) {
      problem(`${label}.factories: exports ${name}, which the record does not describe`)
    }
  }

  const kindArrays = names.filter((name) => name.endsWith('_KINDS') && Array.isArray(surface[name]))
  const layoutTables = names.filter((name) => name.endsWith('_LAYOUTS') && isPlainObject(surface[name]))
  const shippedKinds = new Set(kindArrays.flatMap((name) => surface[name]))
  const describedKinds = new Set((record.kinds ?? []).map((kind) => kind.value))

  for (const kind of describedKinds) {
    if (!shippedKinds.has(kind)) {
      problem(`${label}.kinds: "${kind}" is not in any exported *_KINDS array`)
    }
  }

  for (const kind of shippedKinds) {
    if (!describedKinds.has(kind)) {
      problem(`${label}.kinds: ${kindArrays.join(', ')} ships "${kind}" undescribed`)
    }
  }

  // Every factory named by a layouts table must be described by name, and the
  // record's kind -> factory pairing must agree with the table: a record that
  // says `k-min` is constructed by `maxKHeap` would otherwise pass.
  const factoryByKind = new Map((record.kinds ?? []).map((kind) => [kind.value, kind.factory]))

  for (const table of layoutTables) {
    for (const [kind, value] of Object.entries(surface[table])) {
      const name = value?.name

      if (typeof name === 'string' && functions.includes(name) && !describedFactories.has(name)) {
        problem(`${label}.factories: ${table} constructs ${name}, which the record does not describe`)
      }

      const described = factoryByKind.get(kind)

      // Compare by identity, not by `.name`: a bundler may suffix a local
      // function name. A `prefix*` entry names a family rather than one export,
      // so it has nothing to compare against here.
      if (described !== undefined && !described.endsWith('*') && surface[described] !== value) {
        problem(`${label}.kinds: kind "${kind}" names ${described}, but ${table} pairs it with ${String(name)}`)
      }
    }
  }

  const shippedErrorClasses = names.filter((name) => name.endsWith('Error') && isClassFunction(surface[name]))
  const describedClasses = new Set(record.errors?.classes ?? [])

  for (const name of describedClasses) {
    if (!shippedErrorClasses.includes(name)) {
      problem(`${label}.errors.classes: "${name}" is not an exported class`)
    }
  }

  for (const name of shippedErrorClasses) {
    if (!describedClasses.has(name)) {
      problem(`${label}.errors.classes: exports ${name} undescribed`)
    }
  }

  const shippedCodes = new Set(
    names
      .filter((name) => name.endsWith('_ERROR_CODES') && Array.isArray(surface[name]))
      .flatMap((name) => surface[name]),
  )
  const describedCodes = new Set(record.errors?.codes ?? [])

  for (const code of describedCodes) {
    if (!shippedCodes.has(code)) {
      problem(`${label}.errors.codes: "${code}" is not in any exported *_ERROR_CODES list`)
    }
  }

  for (const code of shippedCodes) {
    if (!describedCodes.has(code)) {
      problem(`${label}.errors.codes: "${code}" ships undescribed`)
    }
  }

  // A code a factory says it can raise must belong to the module's closed set,
  // or name the sibling module it delegates to. `throws` is what an agent
  // branches on before calling, so an unqualified code no error class in this
  // package can carry is a promise the package cannot keep, and a delegated one
  // has to say where it comes from.
  for (const factory of record.factories ?? []) {
    for (const code of factory.throws ?? []) {
      if (DELEGATED_CODE.test(code)) {
        continue
      }

      if (!shippedCodes.has(code)) {
        problem(`${label}.factories.${factory.name}.throws: "${code}" is not in any exported *_ERROR_CODES list`)
      }
    }
  }

  const shippedSerialization = functions.filter((name) => /^(serialize|deserialize)/.test(name)).toSorted()

  if (record.serialization === null) {
    if (shippedSerialization.length > 0) {
      problem(`${label}.serialization: exports ${shippedSerialization.join(', ')} but the record declares no format`)
    }
  } else {
    const describedFunctions = [...(record.serialization?.functions ?? [])].toSorted()
    const missing = difference(shippedSerialization, describedFunctions)
    const extra = difference(describedFunctions, shippedSerialization)

    for (const name of missing) {
      problem(`${label}.serialization.functions: exports ${name} undescribed`)
    }

    for (const name of extra) {
      problem(`${label}.serialization.functions: describes ${name}, which is not exported`)
    }
  }

  if (record.serialization !== null) {
    for (const format of record.serialization?.formats ?? []) {
      if (!['binary', 'json'].includes(format)) {
        problem(`${label}.serialization.formats: "${format}" is not a format`)
      }
    }
  }
}

/**
 * Serialization parses untrusted input with zod/mini, so it lives behind the
 * `./wire` subpath and the main entrypoint never loads it.
 */
function validateWireSplit(record, manifest, surface, wireSurface, label) {
  if (manifest.name === WIRE_PACKAGE) {
    return
  }

  const mainSerialization = exportedNames(surface).filter((name) => /^(serialize|deserialize)/.test(name))

  for (const name of mainSerialization) {
    problem(`${label}: the main entrypoint exports ${name}; serialization belongs in "${manifest.name}/wire"`)
  }

  if (record.serialization === null) {
    return
  }

  const expected = `${manifest.name}/wire`

  if (wireSurface === undefined) {
    problem(`${label}.serialization: ${manifest.name} declares serialization but has no "./wire" export`)
  }

  if (record.serialization?.entrypoint !== expected) {
    problem(`${label}.serialization.entrypoint: expected "${expected}"`)
  }
}

/** The chunk `packages/tsdown.config.mts` groups the inlined parser into. */
const PARSER_CHUNK = /\/zod-[\w-]+\.mjs$/
const PARSER_IMPORT = /from\s*["'](arktype|zod(\/[\w-]+)?)["']|import\s*\(\s*["'](arktype|zod(\/[\w-]+)?)["']\s*\)/

/** Follow the built main entrypoint's relative imports and fail if any module in that graph is, or imports, a parser. */
function validateMainLoadsNoParser(workspace, label) {
  const entry = workspace.manifest.exports?.['.']
  const start = entry?.import ?? entry?.default

  if (typeof start !== 'string') {
    return
  }

  const pending = [`${workspace.path}/${start}`]
  const seen = new Set()

  while (pending.length > 0) {
    const path = pending.pop()

    if (seen.has(path)) {
      continue
    }

    seen.add(path)
    const source = readFileSync(path, 'utf8')

    if (PARSER_CHUNK.test(path) || PARSER_IMPORT.test(source)) {
      problem(`${label}: the main entrypoint loads a parser through ${path.slice(workspace.path.length + 1)}`)
      return
    }

    for (const match of source.matchAll(/from\s*["'](\.{1,2}\/[^"']+)["']/g)) {
      pending.push(new URL(match[1], `file://${path}`).pathname)
    }
  }
}

async function validateRecordAgainstPackage(record, workspace, label) {
  const { manifest, directory } = workspace

  if (record.module !== manifest.name) {
    problem(`${label}.module: expected "${manifest.name}"`)
  }

  if (typeof record.since === 'string' && !isVersionAtMost(record.since, manifest.version)) {
    problem(`${label}.since: ${record.since} is newer than the package version ${manifest.version}`)
  }

  for (const factory of record.factories ?? []) {
    if (typeof factory.since === 'string' && !isVersionAtMost(factory.since, manifest.version)) {
      problem(`${label}.factories.${factory.name}.since: ${factory.since} is newer than ${manifest.version}`)
    }
  }

  const expectedLayer = EXPECTED_LAYER[manifest.name]

  if (expectedLayer === undefined) {
    problem(`${label}.layer: ${manifest.name} is not placed on the tower in scripts/capabilities.mjs`)
  } else if (record.layer !== expectedLayer) {
    problem(`${label}.layer: expected "${expectedLayer}" from the tower in agent-interface.md`)
  }

  if (!Array.isArray(manifest.files) || !manifest.files.includes('*/knotkit.capability.json')) {
    problem(`packages/package.json: "*/knotkit.capability.json" must be listed in "files"`)
  }

  const bench = record.evidence?.bench

  if (bench === null) {
    // A module that ships no timed hot path states that here instead of pointing at a suite that does not exist.
  } else if (typeof bench === 'string') {
    if (!bench.startsWith(`packages/${directory}/`)) {
      problem(`${label}.evidence.bench: must point inside packages/${directory}`)
    }

    const benchPath = `${repositoryRoot}/${bench}`

    let exists = false

    try {
      exists = statSync(benchPath).isDirectory()
    } catch {
      exists = false
    }

    if (!exists) {
      problem(`${label}.evidence.bench: ${bench} is not a directory`)
    }
  } else {
    problem(`${label}.evidence.bench: expected a repository-relative path or null`)
  }

  await validateEvaluationAgreement(record, `${label}.evidence.evaluations`)

  // A record's example is the one part of tier 1 a caller can execute, so the
  // address it names must be a real file in the package's own tests and not a
  // snippet that only exists in the record.
  for (const factory of record.factories ?? []) {
    const example = factory.example

    if (example === undefined) {
      continue
    }

    const relative = example.file

    if (relative.startsWith('/') || relative.split('/').includes('..')) {
      problem(`${label}.factories.${factory.name}.example.file: expected a path inside packages/${directory}`)
      continue
    }

    if (!relative.startsWith('__tests__/examples/')) {
      problem(`${label}.factories.${factory.name}.example.file: expected a path under __tests__/examples/`)
      continue
    }

    let exists = false

    try {
      exists = statSync(`${repositoryRoot}/packages/${directory}/${relative}`).isFile()
    } catch {
      exists = false
    }

    if (!exists) {
      problem(`${label}.factories.${factory.name}.example.file: ${relative} is not a file`)
    }
  }
}

function renderIndex(modules, manifest) {
  return `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, package: manifest.name, version: manifest.version, modules }, null, 2)}\n`
}

/** Preinstall guidance only. API details come from the installed capability index. */
function renderSkillRouting(modules, manifest) {
  const header = [
    '# Preinstall routing',
    '',
    `Generated from the capability records for \`${manifest.name}@${manifest.version}\`.`,
    'Match the task to a module here. Use the installed capability index for API details.',
  ].join('\n')
  const sections = modules.map(({ module, oneLiner, solves, notFor }) =>
    [
      `## \`${module}\``,
      '',
      oneLiner,
      '',
      ...solves.map((need) => `- ${need}`),
      '',
      'Use another option for these cases.',
      '',
      ...notFor.map(({ need, use }) => `- ${need} → ${use}`),
    ].join('\n'),
  )

  return `${[header, ...sections].join('\n\n')}\n`
}

/**
 * Run the repository's formatter so generation and the byte-for-byte CI check
 * agree with the formatting enforced elsewhere in the repository.
 */
function formatGeneratedText(text, filename) {
  const scratchDirectory = mkdtempSync(`${tmpdir()}/knotkit-capabilities-`)
  const scratch = `${scratchDirectory}/${filename}`

  try {
    writeFileSync(scratch, text)
    const formatter = Bun.spawnSync({
      cmd: [`${repositoryRoot}/node_modules/.bin/oxfmt`, scratch],
      cwd: repositoryRoot,
      stdout: 'ignore',
      stderr: 'pipe',
    })

    if (formatter.exitCode !== 0) {
      throw new Error(`oxfmt failed on generated ${filename}`)
    }

    return readFileSync(scratch, 'utf8')
  } finally {
    rmSync(scratchDirectory, { recursive: true, force: true })
  }
}

/** One heading per domain in `scripts/module-domains.ts`, one bullet per module, the bullet text its `oneLiner`. */
function renderModuleList(records, link) {
  const byDirectory = new Map(records.map((record) => [record.module.slice('knotkit/'.length), record]))
  const placed = new Set(domains.flatMap((domain) => domain.modules))

  for (const directory of byDirectory.keys()) {
    if (!placed.has(directory)) {
      throw new Error(`knotkit/${directory} belongs to no domain. Add it to scripts/module-domains.ts.`)
    }
  }

  const sections = domains.map((domain) => {
    const bullets = domain.modules.map((directory) => {
      const record = byDirectory.get(directory)

      if (record === undefined) {
        throw new Error(`scripts/module-domains.ts lists ${directory}, which has no documented capability record`)
      }

      return `- [\`${record.module}\`](${link(directory)}): ${record.oneLiner}`
    })

    return [`### ${domain.label}`, '', ...bullets].join('\n')
  })

  return sections.join('\n\n')
}

/** Replace the text between the module-list markers, keeping the rest of the README as written. */
function spliceModuleList(path, list) {
  const text = readFileSync(path, 'utf8')
  const start = text.indexOf(MODULE_LIST_START)
  const end = text.indexOf(MODULE_LIST_END)

  if (start < 0 || end < start) {
    throw new Error(`${path}: expected the module-list markers ${MODULE_LIST_START} and ${MODULE_LIST_END}`)
  }

  return `${text.slice(0, start + MODULE_LIST_START.length)}\n\n${list}\n\n${text.slice(end)}`
}

function generatedFiles(records, manifest) {
  const modules = records.toSorted((left, right) => left.module.localeCompare(right.module))
  const routed = modules.filter((record) => isDocumentedModule(record.module))

  return [
    { path: indexPath, text: formatGeneratedText(renderIndex(modules, manifest), 'capabilities.json') },
    {
      path: skillRoutingPath,
      text: formatGeneratedText(renderSkillRouting(routed, manifest), 'routing.md'),
    },
    ...moduleListReadmes.map(({ path, link }) => ({
      path,
      text: formatGeneratedText(spliceModuleList(path, renderModuleList(routed, link)), 'README.md'),
    })),
  ]
}

/**
 * Check what the generated documents cannot: every module README links the
 * license, and every `notFor` route that names a module resolves to a record.
 */
async function checkRoutingCoverage(records) {
  for (const record of records) {
    const moduleReadmePath = `${packagesRoot}/${record.module.slice('knotkit/'.length)}/README.md`
    const moduleReadme = await Bun.file(moduleReadmePath).text()
    const licenseTargets = [...moduleReadme.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1])

    if (!licenseTargets.some((target) => resolve(dirname(moduleReadmePath), target) === `${packagesRoot}/LICENSE`)) {
      problem(`${record.module}: README.md must link the license as ../LICENSE (packages/LICENSE)`)
    }

    for (const { use } of record.notFor) {
      const routes = new Set(use.match(/knotkit\/[a-z0-9-]+/g) ?? [])

      for (const route of routes) {
        if (records.every((candidate) => candidate.module !== route)) {
          problem(`${record.module}.notFor: routes to unknown module ${route}`)
        }
      }
    }
  }

  await checkProblemInventory()
}

/**
 * `problems/README.md` is the index a reader and an agent use to find a
 * workload. A problem directory no row mentions is a benchmark nobody can
 * discover, and a row whose directory is gone sends a reader to a 404.
 */
async function checkProblemInventory() {
  const directory = `${repositoryRoot}/problems`
  const readme = await Bun.file(`${directory}/README.md`).text()
  const listed = new Set([...readme.matchAll(/\]\(\.\/([a-z0-9-]+)/g)].map((match) => match[1]))
  const shipped = new Set()

  for await (const entry of new Bun.Glob('*/package.json').scan({ cwd: directory })) {
    shipped.add(entry.split('/')[0])
  }

  for (const name of shipped) {
    if (!listed.has(name)) {
      problem(`problems/README.md: no row for problems/${name}`)
    }
  }

  for (const name of listed) {
    if (!shipped.has(name)) {
      problem(`problems/README.md: lists problems/${name}, which has no package manifest`)
    }
  }
}

/** An import or re-export statement, not a specifier quoted in a doc comment. */
const SIBLING_IMPORT = /^(?:\}|import|export)[^\n]*?\bfrom\s+'knotkit\/([a-z0-9-]+)(?:\/wire)?'/gm

/**
 * The tower in `contributing/design/agent-interface.md`: a module names modules in its own
 * layer or below, and no chain of imports returns to where it started. One manifest
 * no longer declares who may import whom, so the sources are read instead.
 */
async function checkTower(records) {
  const layerOf = new Map(records.map((record) => [record.module.slice('knotkit/'.length), record.layer]))
  const imports = new Map()

  for (const directory of layerOf.keys()) {
    const siblings = new Set()

    for await (const file of new Bun.Glob('**/*.ts').scan({ cwd: `${packagesRoot}/${directory}/src` })) {
      const source = await Bun.file(`${packagesRoot}/${directory}/src/${file}`).text()

      for (const match of source.matchAll(SIBLING_IMPORT)) {
        if (match[1] !== directory) {
          siblings.add(match[1])
        }
      }
    }

    imports.set(directory, siblings)
  }

  for (const [directory, siblings] of imports) {
    for (const sibling of siblings) {
      if (sibling === 'testing' && directory !== 'testing') {
        problem(`packages/${directory}/src: imports knotkit/testing, which only tests and benchmarks may import`)
      } else if (!layerOf.has(sibling)) {
        problem(`packages/${directory}/src: imports knotkit/${sibling}, which is not a module`)
      } else if (LAYERS.indexOf(layerOf.get(sibling)) > LAYERS.indexOf(layerOf.get(directory))) {
        problem(
          `packages/${directory}/src: a ${layerOf.get(directory)} module imports knotkit/${sibling} from the ${layerOf.get(sibling)} layer above it`,
        )
      }
    }
  }

  const settled = new Set()
  const visit = (directory, trail) => {
    if (trail.includes(directory)) {
      problem(`import cycle: ${[...trail.slice(trail.indexOf(directory)), directory].join(' -> ')}`)
      return
    }

    if (settled.has(directory)) {
      return
    }

    for (const sibling of imports.get(directory) ?? []) {
      visit(sibling, [...trail, directory])
    }

    settled.add(directory)
  }

  for (const directory of imports.keys()) {
    visit(directory, [])
  }
}

/** A synthetic factory, so a fixture surface has one export the record omits. */
function exampleFactory() {
  return 1
}

function aFactory() {
  return 1
}

function bFactory() {
  return 2
}

function undescribedSurface() {
  return { exampleFactory, EXAMPLE_KINDS: ['only'], __EXAMPLE_LAYOUTS: { only: exampleFactory } }
}

function mispairedSurface() {
  return { aFactory, bFactory, EXAMPLE_KINDS: ['only'], __EXAMPLE_LAYOUTS: { only: aFactory } }
}

/**
 * Prove the checks reject what they claim to reject.
 *
 * A checker nobody checks is a comment. Each case below breaks one rule in a
 * synthetic record and asserts that the rule reports; a case that stops
 * producing its problem fails this run, so a validator that silently stops
 * matching cannot keep CI green.
 */
function selfTest() {
  const empty = {
    module: 'knotkit/example',
    layer: 'structure',
    oneLiner: 'Example',
    solves: ['a', 'b', 'c'],
    notFor: [{ need: 'something', use: 'a library' }],
    factories: [],
    kinds: [],
    injects: [],
    serialization: null,
    errors: { classes: [], codes: [] },
    evidence: { bench: 'packages/example/__tests__/bench', evaluations: null },
    since: '0.1.0',
  }
  const cases = [
    {
      name: 'repeated accuracy with an offset outside its declared window',
      record: {
        ...empty,
        evidence: {
          ...empty.evidence,
          evaluations: {
            scope: {
              aggregation: REPEATED_EVALUATION_AGGREGATION,
              accuracyRepetitions: 32,
              inputSize: 256,
              scalarKinds: ['uint32'],
            },
            measurements: [
              {
                family: 'hyperloglog',
                metric: 'relative-error',
                repetitions: 32,
                worstRepetition: { scalarKind: 'uint32', index: 2, offset: 256 },
              },
            ],
          },
        },
      },
      expected: '.worstRepetition.offset: must equal index times scope.inputSize',
    },
    {
      name: 'false-positive rate that disagrees with the counts',
      record: {
        ...empty,
        evidence: {
          ...empty.evidence,
          evaluations: {
            measurements: [
              {
                metric: 'false-positive-rate',
                measured: 0.01,
                sampleSize: 4096,
                falsePositives: 1,
                absentQueries: 4096,
              },
            ],
          },
        },
      },
      expected: 'sampleSize and measured must agree with the false-positive counts',
    },
    {
      name: 'false-positive rate above one',
      record: {
        ...empty,
        evidence: {
          ...empty.evidence,
          evaluations: { measurements: [{ metric: 'false-positive-rate', measured: 1.01 }] },
        },
      },
      expected: '.measurements[0].measured: expected a number in [0, 1]',
    },
    {
      name: 'evaluation metric outside the closed set',
      record: {
        ...empty,
        evidence: { ...empty.evidence, evaluations: { measurements: [{ metric: 'unrecognized-metric' }] } },
      },
      expected: '.measurements[0].metric: expected one of',
    },
    {
      name: 'unknown field',
      record: { ...empty, version: '0.1.0' },
      expected: 'unknown field "version"',
    },
    {
      name: 'advice instead of a predicate',
      record: {
        ...empty,
        kinds: [{ value: 'only', factory: 'example', chooseWhen: 'prefer it', cost: 'O(1)' }],
      },
      expected: '"prefer" is advice',
    },
    {
      name: 'notFor that routes nowhere',
      record: { ...empty, notFor: [{ need: 'something', use: 'nothing' }] },
      expected: 'is not a destination',
    },
    {
      name: 'too few solves',
      record: { ...empty, solves: ['a'] },
      expected: 'expected at least 3 entries',
    },
    {
      name: 'undescribed factory',
      record: empty,
      expected: 'exports exampleFactory, which the record does not describe',
      surface: undescribedSurface(),
    },
    {
      name: 'kind paired with the wrong factory',
      record: {
        ...empty,
        factories: [
          {
            name: 'aFactory',
            returns: 'A',
            summary: 'a',
            since: '0.1.0',
            mutates: false,
            throws: [],
            complexity: null,
          },
          {
            name: 'bFactory',
            returns: 'B',
            summary: 'b',
            since: '0.1.0',
            mutates: false,
            throws: [],
            complexity: null,
          },
        ],
        kinds: [{ value: 'only', factory: 'bFactory', chooseWhen: 'n exceeds 10', cost: 'O(1)' }],
      },
      expected: '__EXAMPLE_LAYOUTS pairs it with aFactory',
      surface: mispairedSurface(),
    },
    {
      name: 'undescribed error class',
      record: { ...empty, errors: { classes: [], codes: [] } },
      expected: 'exports ExampleInvalidInputError undescribed',
      surface: { ExampleInvalidInputError: class {} },
    },
    {
      name: 'missing required field',
      record: { ...empty, layer: undefined },
      expected: 'expected one of vocabulary, substrate, structure, policy',
    },
    {
      name: 'kind missing from the exported enumeration',
      record: {
        ...empty,
        factories: [
          {
            name: 'aFactory',
            returns: 'A',
            summary: 'a',
            since: '0.1.0',
            mutates: false,
            throws: [],
            complexity: null,
          },
        ],
        kinds: [{ value: 'absent', factory: 'aFactory', chooseWhen: 'n exceeds 10', cost: 'O(1)' }],
      },
      expected: '"absent" is not in any exported *_KINDS array',
      surface: { aFactory, EXAMPLE_KINDS: ['only'], __EXAMPLE_LAYOUTS: { only: aFactory } },
    },
    {
      name: 'kind naming a factory that does not exist',
      record: {
        ...empty,
        factories: [
          {
            name: 'aFactory',
            returns: 'A',
            summary: 'a',
            since: '0.1.0',
            mutates: false,
            throws: [],
            complexity: null,
          },
        ],
        kinds: [{ value: 'only', factory: 'ghostFactory', chooseWhen: 'n exceeds 10', cost: 'O(1)' }],
      },
      expected: 'names ghostFactory, which is not an exported factory',
      surface: { aFactory, EXAMPLE_KINDS: ['only'], __EXAMPLE_LAYOUTS: { only: aFactory } },
    },
    {
      name: 'error code absent from the closed list',
      record: { ...empty, errors: { classes: [], codes: ['GHOST_CODE'] } },
      expected: '"GHOST_CODE" is not in any exported *_ERROR_CODES list',
      surface: { EXAMPLE_ERROR_CODES: ['REAL_CODE'] },
    },
    {
      name: 'factory throwing a code outside the closed set',
      record: {
        ...empty,
        factories: [
          {
            name: 'aFactory',
            returns: 'A',
            summary: 'a',
            since: '0.1.0',
            mutates: false,
            throws: ['GHOST_CODE'],
            complexity: null,
          },
        ],
        kinds: [{ value: 'only', factory: 'aFactory', chooseWhen: 'n exceeds 10', cost: 'O(1)' }],
      },
      expected: '.throws: "GHOST_CODE" is not in any exported *_ERROR_CODES list',
      surface: { aFactory, EXAMPLE_KINDS: ['only'], __EXAMPLE_LAYOUTS: { only: aFactory } },
    },
    {
      name: 'serialization function the package does not export',
      record: {
        ...empty,
        serialization: {
          formats: ['binary'],
          functions: ['serializeGhost'],
          wireVersion: 1,
          stability: 'schema-versioned',
        },
      },
      expected: 'describes serializeGhost, which is not exported',
      surface: {},
    },
  ]

  for (const testCase of cases) {
    const before = problems.length

    validateRecordShape(testCase.record, testCase.name)

    if (testCase.surface !== undefined && problems.length === before) {
      validateRecordAgainstSurface(testCase.record, testCase.surface, testCase.name)
    }

    const reported = problems.splice(before)
    const found = reported.some((message) => message.includes(testCase.expected))

    if (!found) {
      console.error(`self-test "${testCase.name}" reported no problem containing "${testCase.expected}"`)
      return false
    }
  }

  // The delegated half of the `throws` rule: an address that does not resolve.
  const delegatedCases = [
    {
      records: [
        {
          module: 'knotkit/example',
          errors: { codes: [] },
          factories: [{ name: 'aFactory', throws: ['knotkit/absent:CODE'] }],
        },
      ],
      expected: '"knotkit/absent:CODE" names an unknown module',
    },
    {
      records: [
        {
          module: 'knotkit/example',
          errors: { codes: [] },
          factories: [{ name: 'aFactory', throws: ['knotkit/sibling:GHOST_CODE'] }],
        },
        { module: 'knotkit/sibling', errors: { codes: ['REAL_CODE'] }, factories: [] },
      ],
      expected: "is not in knotkit/sibling's *_ERROR_CODES list",
    },
  ]

  for (const { records, expected } of delegatedCases) {
    const before = problems.length

    validateDelegatedThrows(records)
    const reported = problems.splice(before)

    if (!reported.some((message) => message.includes(expected))) {
      console.error(`self-test "delegated throws" reported no problem containing "${expected}"`)
      return false
    }
  }

  return true
}

async function publishEvaluation() {
  const [subcommand, artifact, option, replacementRevision] = args
  const replaceRevision = option === '--replace-revision'

  if (
    subcommand !== 'publish-evaluation' ||
    !artifact?.startsWith('evidence/evaluations/scalar-sketch/') ||
    (args.length !== 2 && !(replaceRevision && (args.length === 3 || args.length === 4)))
  ) {
    throw new Error(
      'Usage: bun scripts/capabilities.mjs publish-evaluation evidence/evaluations/scalar-sketch/<version>/<revision>/claims.json [--replace-revision [<revision>]]',
    )
  }

  const label = 'scalar-sketch/knotkit.capability.json'
  const recordPath = `${packagesRoot}/${label}`
  const record = await readJson(recordPath)

  if (!validateRecordShape(record, label)) {
    throw new Error(problems.join('\n'))
  }

  const evaluations = await evaluationFromArtifact(record, artifact, { replaceRevision, replacementRevision })

  validateEvaluationShape(evaluations, `${label}.evidence.evaluations`)

  if (problems.length > 0) {
    throw new Error(problems.join('\n'))
  }

  record.evidence.evaluations = evaluations
  const text = formatGeneratedText(`${JSON.stringify(record, null, 2)}\n`, 'knotkit.capability.json')

  await Bun.write(recordPath, text)
  console.log(`Published ${evaluations.measurements.length} accuracy claims from ${artifact}`)
}

async function main() {
  if (command === 'publish-evaluation') {
    await publishEvaluation()
    return
  }

  const workspaces = await listPackages()
  const packageManifest = await readJson(`${packagesRoot}/package.json`)
  const filtered = packageFilter
    ? workspaces.filter(
        (workspace) => workspace.directory === packageFilter || workspace.manifest.name === packageFilter,
      )
    : workspaces

  if (filtered.length === 0) {
    throw new Error(`no package matches ${packageFilter}`)
  }

  const records = []
  const seen = new Set()

  for (const workspace of filtered) {
    const { directory, manifest } = workspace
    const label = `${directory}/knotkit.capability.json`

    if (manifest.private === true) {
      problem(`${label}: ${manifest.name} is private and must not carry a published record`)
      continue
    }

    const { recordPath } = workspace

    if (!(await Bun.file(recordPath).exists())) {
      problem(`${label}: missing; every publishable package carries one`)
      continue
    }

    if (seen.has(manifest.name)) {
      problem(`${label}: duplicate record for ${manifest.name}`)
    }

    seen.add(manifest.name)

    let record

    try {
      record = await readJson(recordPath)
    } catch (error) {
      problem(`${label}: not valid JSON (${error instanceof Error ? error.message : 'parse failure'})`)
      continue
    }

    if (!isPlainObject(record)) {
      problem(`${label}: expected a JSON object`)
      continue
    }

    const usable = validateRecordShape(record, label)

    if (!usable) {
      continue
    }

    await validateRecordAgainstPackage(record, workspace, label)

    const surface = await loadSurface(workspace)
    const wireSurface =
      workspace.manifest.exports?.['./wire'] === undefined ? undefined : await loadSurface(workspace, './wire')

    validateRecordAgainstSurface(record, wireSurface === undefined ? surface : { ...surface, ...wireSurface }, label)
    validateWireSplit(record, workspace.manifest, surface, wireSurface, label)
    validateMainLoadsNoParser(workspace, label)

    records.push(record)
  }

  if (packageFilter === undefined) {
    for (const workspace of workspaces) {
      if (workspace.manifest.private !== true && !seen.has(workspace.manifest.name)) {
        problem(`packages/${workspace.directory}: publishable package without a record`)
      }
    }
  }

  if (problems.length > 0) {
    console.error(`Capability records failed ${problems.length} check(s):\n`)

    for (const message of problems) {
      console.error(`  - ${message}`)
    }

    process.exit(1)
  }

  if (command === 'build') {
    if (packageFilter !== undefined) {
      console.log(`Validated ${records.length} record(s); generated files unchanged (partial run)`)
      return
    }

    for (const { path, text } of generatedFiles(records, packageManifest)) {
      await Bun.write(path, text)
      console.log(`Wrote ${path.slice(repositoryRoot.length + 1)}`)
    }

    return
  }

  if (packageFilter === undefined) {
    await checkRoutingCoverage(records)
    await checkTower(records)
    validateDelegatedThrows(records)

    for (const { path, text } of generatedFiles(records, packageManifest)) {
      const file = Bun.file(path)
      const label = path.slice(repositoryRoot.length + 1)

      if (!(await file.exists())) {
        problem(`${label}: missing; run bun run capabilities:build`)
      } else if ((await file.text()) !== text) {
        problem(`${label}: stale; run bun run capabilities:build`)
      }
    }

    if (!selfTest()) {
      console.error('Capability checks failed their own self-test, so a passing run would prove nothing.')
      process.exit(1)
    }

    if (problems.length > 0) {
      console.error(`Capability records failed ${problems.length} check(s):\n`)

      for (const message of problems) {
        console.error(`  - ${message}`)
      }

      process.exit(1)
    }
  }

  console.log(`Capability records verified for ${records.length} package(s)`)
}

await main()

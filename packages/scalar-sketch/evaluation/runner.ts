import type {
  BaselineClassification,
  EvaluationCase,
  EvaluationFamily,
  EvaluationRuntime,
  EvaluationScalarKind,
  EvaluationScalarValue,
} from './cases.ts'
import {
  BLOOM_ACCURACY_ABSENT_OFFSET,
  BLOOM_ACCURACY_ABSENT_QUERIES,
  EVALUATION_ACCURACY_REPETITIONS,
  EVALUATION_CASES,
  EVALUATION_CASE_SCOPE,
  MINHASH_ACCURACY_OVERLAPS,
  accuracyRepetitionOffset,
  createScalarStream,
} from './cases.ts'
import { admitEvaluationRecord } from './admission.ts'
import {
  EVALUATION_BATCH_INVOCATIONS_PER_SAMPLE,
  EVALUATION_MEASURED_REPETITIONS,
  EVALUATION_MINHASH_CONSTRUCTION_INVOCATIONS_PER_SAMPLE,
  EVALUATION_SCALAR_INVOCATIONS_PER_SAMPLE,
  EVALUATION_SCHEMA_VERSION,
  EVALUATION_WARMUP_REPETITIONS,
  median,
  medianAbsoluteDeviation,
  summarizeAccuracy,
} from './protocol.ts'
import type { EvaluationAccuracy, EvaluationEnvironment, EvaluationOperation, EvaluationRawRecord } from './protocol.ts'

interface GenericSketch {
  readonly stateByteLength: number
  readonly blockCount?: number
  readonly precision?: number
  readonly width?: number
  readonly depth?: number
  readonly signatureSize?: number
  readonly update: (value: never, weight?: number) => void
  readonly mightContain?: (value: never) => boolean
  readonly estimate?: (value?: never) => number
  readonly similarity?: (other: GenericSketch) => number
  readonly merge: (other: never) => void
  readonly reduce: (...dimensions: number[]) => GenericSketch
}

interface KnotkitApi {
  readonly [factory: string]: unknown
  readonly serializeScalarSketch: (sketch: never) => Uint8Array
  readonly deserializeScalarSketch: (bytes: Uint8Array) => GenericSketch
}

interface BloomFiltersApi {
  readonly BloomFilter: {
    readonly create: (items: number, falsePositiveRate: number) => CompetitorSketch
  }
  readonly HyperLogLog: new (registerCount: number) => CompetitorSketch
  readonly CountMinSketch: new (width: number, depth: number) => CompetitorSketch
}

interface CompetitorSketch {
  seed: number
  readonly _filter?: { readonly size: number }
  readonly _registers?: readonly number[]
  readonly _matrix?: readonly (readonly number[])[]
  readonly add?: (value: never) => void
  readonly has?: (value: never) => boolean
  readonly update?: (value: never, weight?: number) => void
  readonly count?: (value?: never) => number
  readonly saveAsJSON: () => unknown
}

export interface EvaluationMeasurementMetadata {
  readonly hashCost: EvaluationRawRecord['hashCost']
  readonly timedBoundary: string
}

export interface RuntimeEvaluationOptions {
  readonly runtime: EvaluationRuntime
  readonly knotkitRevision: string
  readonly environment: EvaluationEnvironment
  readonly knotkit: KnotkitApi
  readonly bloomFilters: BloomFiltersApi
  readonly bundleBytes: Readonly<Record<'knotkit' | 'bloom-filters', number>>
}

function factoryName(evaluationCase: EvaluationCase): string {
  const scalar =
    evaluationCase.scalarKind === 'uint32'
      ? 'uint32'
      : evaluationCase.scalarKind === 'uint64'
        ? 'uint64'
        : evaluationCase.scalarKind
  const family =
    evaluationCase.family === 'split-block-bloom-filter'
      ? 'SplitBlockBloomFilter'
      : evaluationCase.family === 'hyperloglog'
        ? 'HyperLogLog'
        : evaluationCase.family === 'count-min-sketch'
          ? 'CountMinSketch'
          : 'MinHash'

  return `${scalar}${family}`
}

function createKnotkit(api: Readonly<Record<string, unknown>>, evaluationCase: EvaluationCase): GenericSketch {
  const candidate = api[factoryName(evaluationCase)]

  if (typeof candidate !== 'function') {
    throw new Error(`Missing Knotkit factory ${factoryName(evaluationCase)}`)
  }

  const options =
    evaluationCase.family === 'split-block-bloom-filter'
      ? { expectedEntries: evaluationCase.inputSize, targetFalsePositiveProbability: 0.01, seed: 7n }
      : evaluationCase.family === 'hyperloglog'
        ? { precision: 10, seed: 7n }
        : evaluationCase.family === 'count-min-sketch'
          ? { epsilon: 0.01, confidence: 0.99, seed: 7n }
          : { signatureSize: 128, seed: 7n }

  return candidate(options) as GenericSketch
}

function competitorValue(value: EvaluationScalarValue, scalarKind: EvaluationScalarKind): string | ArrayBuffer {
  if (scalarKind === 'string') {
    return value as string
  }

  if (scalarKind === 'bytes') {
    const bytes = value as Uint8Array
    const buffer = new ArrayBuffer(bytes.byteLength)

    new Uint8Array(buffer).set(bytes)
    return buffer
  }

  const byteLength = scalarKind === 'uint32' ? 4 : 8
  const buffer = new ArrayBuffer(byteLength)
  const view = new DataView(buffer)

  if (scalarKind === 'uint32') {
    view.setUint32(0, value as number, true)
  } else {
    view.setBigUint64(0, value as bigint, true)
  }

  return buffer
}

function createCompetitor(api: BloomFiltersApi, evaluationCase: EvaluationCase): CompetitorSketch {
  const sketch =
    evaluationCase.family === 'split-block-bloom-filter'
      ? api.BloomFilter.create(evaluationCase.inputSize, 0.01)
      : evaluationCase.family === 'hyperloglog'
        ? new api.HyperLogLog(1 << 10)
        : new api.CountMinSketch(512, 5)

  assertCompetitorMethods(sketch, evaluationCase.family)
  sketch.seed = 7
  return sketch
}

export function assertCompetitorMethods(value: unknown, family: EvaluationFamily): void {
  if (value === null || typeof value !== 'object') {
    throw new Error(`bloom-filters ${family} constructor returned a non-object value`)
  }

  const sketch = value as Partial<CompetitorSketch>
  const methods =
    family === 'split-block-bloom-filter'
      ? (['add', 'has'] as const)
      : family === 'hyperloglog' || family === 'count-min-sketch'
        ? (['update', 'count'] as const)
        : ([] as const)

  for (const method of methods) {
    if (typeof sketch[method] !== 'function') {
      throw new Error(`bloom-filters ${family} adapter is missing ${method}()`)
    }
  }
}

function knotkitUpdate(sketch: GenericSketch, value: EvaluationScalarValue, family: EvaluationFamily): void {
  if (family === 'count-min-sketch') {
    sketch.update(value as never, 1)
  } else {
    sketch.update(value as never)
  }
}

function competitorUpdate(
  sketch: CompetitorSketch,
  value: EvaluationScalarValue,
  evaluationCase: EvaluationCase,
): void {
  const adapted = competitorValue(value, evaluationCase.scalarKind)

  if (evaluationCase.family === 'split-block-bloom-filter') {
    if (typeof sketch.add !== 'function') {
      throw new Error('bloom-filters Bloom adapter is missing add()')
    }

    sketch.add(adapted as never)
  } else {
    if (typeof sketch.update !== 'function') {
      throw new Error(`bloom-filters ${evaluationCase.family} adapter is missing update()`)
    }

    sketch.update(adapted as never, 1)
  }
}

function knotkitQuery(sketch: GenericSketch, value: EvaluationScalarValue, other?: GenericSketch): number {
  if (sketch.mightContain !== undefined) {
    return sketch.mightContain(value as never) ? 1 : 0
  }

  if (sketch.similarity !== undefined && other !== undefined) {
    return sketch.similarity(other)
  }

  if (sketch.estimate !== undefined) {
    return sketch.estimate.length === 0 ? sketch.estimate() : sketch.estimate(value as never)
  }

  return 0
}

function competitorQuery(
  sketch: CompetitorSketch,
  value: EvaluationScalarValue,
  evaluationCase: EvaluationCase,
): number {
  const adapted = competitorValue(value, evaluationCase.scalarKind)

  if (evaluationCase.family === 'split-block-bloom-filter') {
    if (typeof sketch.has !== 'function') {
      throw new Error('bloom-filters Bloom adapter is missing has()')
    }

    return sketch.has(adapted as never) ? 1 : 0
  }

  if (typeof sketch.count !== 'function') {
    throw new Error(`bloom-filters ${evaluationCase.family} adapter is missing count()`)
  }

  if (evaluationCase.family === 'hyperloglog') {
    return sketch.count(false as never)
  }

  return sketch.count(adapted as never)
}

export function evaluationMeasurementMetadata(
  family: EvaluationFamily,
  operation: EvaluationOperation,
): EvaluationMeasurementMetadata {
  if (operation === 'query') {
    switch (family) {
      case 'split-block-bloom-filter':
        return { hashCost: 'included', timedBoundary: 'membership query including scalar hashing' }
      case 'hyperloglog':
        return { hashCost: 'not-applicable', timedBoundary: 'cardinality query over precomputed sketch state' }
      case 'count-min-sketch':
        return { hashCost: 'included', timedBoundary: 'frequency query including scalar hashing' }
      case 'minhash':
        return { hashCost: 'not-applicable', timedBoundary: 'similarity query over precomputed compatible sketches' }
    }
  }

  switch (operation) {
    case 'construction':
      return {
        hashCost: 'not-applicable',
        timedBoundary: 'factory construction including hash binding and state allocation',
      }
    case 'update':
      return { hashCost: 'included', timedBoundary: 'update method including scalar hashing' }
    case 'merge':
      return { hashCost: 'not-applicable', timedBoundary: 'merge method with preconstructed compatible operands' }
    case 'reduce':
      return { hashCost: 'not-applicable', timedBoundary: 'reduction method with source construction outside timing' }
    case 'serialize':
      return { hashCost: 'not-applicable', timedBoundary: 'canonical binary serialization including allocation' }
    case 'restore':
      return { hashCost: 'not-applicable', timedBoundary: 'binary restoration including validation and allocation' }
  }

  throw new Error(`Unsupported evaluation operation ${operation}`)
}

function timeOperation(operation: () => void, operationsPerSample: number, invocationsPerSample: number): number[] {
  const invokeSample = (): void => {
    for (let index = 0; index < invocationsPerSample; index += 1) {
      operation()
    }
  }

  for (let index = 0; index < EVALUATION_WARMUP_REPETITIONS; index += 1) {
    invokeSample()
  }

  const samples: number[] = []

  for (let index = 0; index < EVALUATION_MEASURED_REPETITIONS; index += 1) {
    const started = performance.now()

    invokeSample()
    samples.push(((performance.now() - started) * 1_000_000) / (operationsPerSample * invocationsPerSample))
  }

  return samples
}

function timingInvocations(evaluationCase: EvaluationCase, operation: EvaluationOperation): number {
  if (operation === 'update' || operation === 'query') {
    return EVALUATION_BATCH_INVOCATIONS_PER_SAMPLE
  }

  if (operation === 'construction' && evaluationCase.family === 'minhash') {
    return EVALUATION_MINHASH_CONSTRUCTION_INVOCATIONS_PER_SAMPLE
  }

  return EVALUATION_SCALAR_INVOCATIONS_PER_SAMPLE
}

interface AccuracySketch {
  readonly update: (value: EvaluationScalarValue) => void
  readonly query: (value: EvaluationScalarValue) => number
}

function accuracyResult(
  evaluationCase: EvaluationCase,
  started: number,
  drawErrors: readonly number[],
): EvaluationAccuracy {
  const { metric, targetMaximum } = evaluationCase.accuracy
  const summary = summarizeAccuracy(evaluationCase, drawErrors)

  return {
    metric,
    ...summary,
    targetMaximum,
    admitted: summary.observed <= targetMaximum,
    drawErrors,
    elapsedMilliseconds: performance.now() - started,
  }
}

function measureStreamAccuracy(evaluationCase: EvaluationCase, create: () => AccuracySketch): EvaluationAccuracy {
  const started = performance.now()
  const { scalarKind, inputSize, batchSize, family } = evaluationCase
  const drawErrors = Array.from({ length: EVALUATION_ACCURACY_REPETITIONS }, (_, index) => {
    const stream = createScalarStream(scalarKind, inputSize, accuracyRepetitionOffset(index))
    const { update, query } = create()

    if (family === 'count-min-sketch') {
      const queries = stream.slice(0, batchSize)

      for (let updateIndex = 0; updateIndex < stream.length; updateIndex += 1) {
        update(queries[updateIndex % batchSize] as EvaluationScalarValue)
      }

      const expected = stream.length / batchSize

      return queries.reduce<number>((error, value) => Math.max(error, (query(value) - expected) / stream.length), 0)
    }

    for (const value of stream) {
      update(value)
    }

    if (family === 'split-block-bloom-filter') {
      const absent = createScalarStream(
        scalarKind,
        BLOOM_ACCURACY_ABSENT_QUERIES,
        BLOOM_ACCURACY_ABSENT_OFFSET + index * BLOOM_ACCURACY_ABSENT_QUERIES,
      )

      return absent.reduce<number>((count, value) => count + query(value), 0) / absent.length
    }

    return Math.abs(query(stream[0] as EvaluationScalarValue) - stream.length) / stream.length
  })

  return accuracyResult(evaluationCase, started, drawErrors)
}

export function measureAccuracy(
  api: Readonly<Record<string, unknown>>,
  evaluationCase: EvaluationCase,
): EvaluationAccuracy {
  const { family, scalarKind } = evaluationCase

  if (family !== 'minhash') {
    return measureStreamAccuracy(evaluationCase, () => {
      const sketch = createKnotkit(api, evaluationCase)

      return { update: (value) => knotkitUpdate(sketch, value, family), query: (value) => knotkitQuery(sketch, value) }
    })
  }

  const started = performance.now()
  const template = createKnotkit(api, evaluationCase)
  const { signatureSize } = template

  if (signatureSize === undefined) {
    throw new Error('Missing MinHash signature size')
  }

  const drawErrors: number[] = []

  for (let index = 0; index < EVALUATION_ACCURACY_REPETITIONS; index += 1) {
    const offset = accuracyRepetitionOffset(index)
    // Copy the empty signature while sharing its seeded hash schedule.
    const left = template.reduce(signatureSize)
    const right = template.reduce(signatureSize)
    const window = createScalarStream(scalarKind, evaluationCase.inputSize, offset)

    let leftEnd = 0
    let rightStart = window.length

    for (const { leftSize, shared, jaccard } of MINHASH_ACCURACY_OVERLAPS) {
      // The left prefix and right suffix both grow as their overlap increases.
      const nextRightStart = leftSize - shared

      for (const value of window.slice(leftEnd, leftSize)) {
        knotkitUpdate(left, value, family)
      }

      for (const value of window.slice(nextRightStart, rightStart)) {
        knotkitUpdate(right, value, family)
      }

      drawErrors.push(Math.abs(knotkitQuery(left, window[0] as EvaluationScalarValue, right) - jaccard))
      leftEnd = leftSize
      rightStart = nextRightStart
    }
  }

  return accuracyResult(evaluationCase, started, drawErrors)
}

function reductionArguments(sketch: GenericSketch, family: EvaluationFamily): number[] {
  switch (family) {
    case 'split-block-bloom-filter':
      return [Math.max(1, (sketch.blockCount ?? 2) >>> 1)]
    case 'hyperloglog':
      return [(sketch.precision ?? 10) - 1]
    case 'count-min-sketch':
      return [(sketch.width ?? 512) >>> 1, (sketch.depth ?? 5) - 1]
    case 'minhash':
      return [(sketch.signatureSize ?? 128) >>> 1]
  }

  throw new Error(`Unsupported evaluation family ${family}`)
}

function browserBudget(
  runtime: EvaluationRuntime,
  evaluationCase: EvaluationCase,
  operation: EvaluationOperation,
  medianNanoseconds: number,
): EvaluationRawRecord['browserBudget'] {
  if (runtime !== 'webview' || (operation !== 'update' && operation !== 'query')) {
    return null
  }

  const observedMilliseconds = (medianNanoseconds * evaluationCase.batchSize) / 1_000_000

  return {
    milliseconds: evaluationCase.browserWorkload.budgetMilliseconds,
    observedMilliseconds,
    met: observedMilliseconds <= evaluationCase.browserWorkload.budgetMilliseconds,
  }
}

function rawRecord(
  options: RuntimeEvaluationOptions,
  evaluationCase: EvaluationCase,
  implementation: EvaluationRawRecord['implementation'],
  baselineClassification: BaselineClassification,
  operation: EvaluationOperation,
  measurement: EvaluationMeasurementMetadata,
  samples: number[],
  accuracy: EvaluationAccuracy,
  memory: EvaluationRawRecord['memory'],
): EvaluationRawRecord {
  const center = median(samples)
  const record: EvaluationRawRecord = {
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    caseId: evaluationCase.id,
    family: evaluationCase.family,
    scalarKind: evaluationCase.scalarKind,
    runtime: options.runtime,
    environment: options.environment,
    implementation,
    implementationRevision: implementation === 'knotkit' ? options.knotkitRevision : 'bloom-filters@3.0.4',
    baselineClassification,
    operation,
    configuration: evaluationCase.configuration,
    dataset: `${EVALUATION_CASE_SCOPE.dataset}/${evaluationCase.inputSize}`,
    seed: evaluationCase.seed,
    sampleUnit: 'nanoseconds-per-operation',
    samples,
    median: center,
    uncertainty: { method: 'median-absolute-deviation', value: medianAbsoluteDeviation(samples) },
    accuracy,
    memory,
    hashCost: measurement.hashCost,
    timedBoundary: measurement.timedBoundary,
    browserBudget: browserBudget(options.runtime, evaluationCase, operation, center),
    admitted: false,
    invalidReason: null,
  }

  return admitEvaluationRecord(record)
}

function collectKnotkitCase(options: RuntimeEvaluationOptions, evaluationCase: EvaluationCase): EvaluationRawRecord[] {
  const { knotkit } = options
  const stream = createScalarStream(evaluationCase.scalarKind, evaluationCase.inputSize)
  const batch = stream.slice(0, evaluationCase.batchSize)
  const accuracy = measureAccuracy(knotkit, evaluationCase)
  const querySketch = createKnotkit(knotkit, evaluationCase)
  const mergeLeft = createKnotkit(knotkit, evaluationCase)
  const mergeRight = createKnotkit(knotkit, evaluationCase)

  for (const value of stream) {
    knotkitUpdate(querySketch, value, evaluationCase.family)
  }

  for (const value of stream.slice(0, stream.length / 2)) {
    knotkitUpdate(mergeLeft, value, evaluationCase.family)
  }

  for (const value of stream.slice(stream.length / 2)) {
    knotkitUpdate(mergeRight, value, evaluationCase.family)
  }

  const comparison = createKnotkit(knotkit, evaluationCase)

  for (const value of createScalarStream(evaluationCase.scalarKind, 192, 64)) {
    knotkitUpdate(comparison, value, evaluationCase.family)
  }

  const updateSketch = createKnotkit(knotkit, evaluationCase)
  const serialized = knotkit.serializeScalarSketch(querySketch as never)
  const memory = {
    typedStateBytes: querySketch.stateByteLength,
    serializedBytes: serialized.byteLength,
    bundleBytes: options.bundleBytes.knotkit,
    observedHeapDeltaBytes: null,
    unavailableReason:
      'Per-case heap deltas are not stable enough for a product claim; allocation policy is retained in the manifest.',
  }
  const operations: readonly [EvaluationOperation, () => void, number][] = [
    ['construction', () => void createKnotkit(knotkit, evaluationCase), 1],
    [
      'update',
      () => {
        for (const value of batch) {
          knotkitUpdate(updateSketch, value, evaluationCase.family)
        }
      },
      batch.length,
    ],
    [
      'query',
      () => {
        let sink = 0

        for (const value of batch) {
          sink += knotkitQuery(querySketch, value, comparison)
        }

        if (sink === Number.NEGATIVE_INFINITY) {
          throw new Error('unreachable evaluation sink')
        }
      },
      batch.length,
    ],
    ['merge', () => mergeLeft.merge(mergeRight as never), 1],
    ['reduce', () => void querySketch.reduce(...reductionArguments(querySketch, evaluationCase.family)), 1],
    ['serialize', () => void knotkit.serializeScalarSketch(querySketch as never), 1],
    ['restore', () => void knotkit.deserializeScalarSketch(serialized), 1],
  ]

  return operations.map(([operation, invoke, count]) =>
    rawRecord(
      options,
      evaluationCase,
      'knotkit',
      'qualifying-pure-javascript',
      operation,
      evaluationMeasurementMetadata(evaluationCase.family, operation),
      timeOperation(invoke, count, timingInvocations(evaluationCase, operation)),
      accuracy,
      memory,
    ),
  )
}

function competitorStateBytes(sketch: CompetitorSketch): number {
  if (sketch['_filter'] !== undefined) {
    return Math.ceil(sketch['_filter'].size / 8)
  }

  if (sketch['_registers'] !== undefined) {
    return sketch['_registers'].length * 8
  }

  if (sketch['_matrix'] !== undefined) {
    return sketch['_matrix'].reduce((bytes, row) => bytes + row.length * 8, 0)
  }

  return 0
}

export function measureCompetitorAccuracy(api: BloomFiltersApi, evaluationCase: EvaluationCase): EvaluationAccuracy {
  return measureStreamAccuracy(evaluationCase, () => {
    const sketch = createCompetitor(api, evaluationCase)

    return {
      update: (value) => competitorUpdate(sketch, value, evaluationCase),
      query: (value) => competitorQuery(sketch, value, evaluationCase),
    }
  })
}

function collectCompetitorCase(
  options: RuntimeEvaluationOptions,
  evaluationCase: EvaluationCase,
): EvaluationRawRecord[] {
  if (evaluationCase.baseline.classification !== 'qualifying-pure-javascript') {
    return []
  }

  const stream = createScalarStream(evaluationCase.scalarKind, evaluationCase.inputSize)
  const batch = stream.slice(0, evaluationCase.batchSize)
  const accuracy = measureCompetitorAccuracy(options.bloomFilters, evaluationCase)
  const querySketch = createCompetitor(options.bloomFilters, evaluationCase)

  for (const value of stream) {
    competitorUpdate(querySketch, value, evaluationCase)
  }

  const updateSketch = createCompetitor(options.bloomFilters, evaluationCase)
  const serializedBytes = new TextEncoder().encode(JSON.stringify(querySketch.saveAsJSON())).byteLength
  const memory = {
    typedStateBytes: competitorStateBytes(querySketch),
    serializedBytes,
    bundleBytes: options.bundleBytes['bloom-filters'],
    observedHeapDeltaBytes: null,
    unavailableReason: 'The competitor stores number arrays; logical numeric-state bytes use eight bytes per element.',
  }
  const operations: readonly [EvaluationOperation, () => void, number][] = [
    ['construction', () => void createCompetitor(options.bloomFilters, evaluationCase), 1],
    [
      'update',
      () => {
        for (const value of batch) {
          competitorUpdate(updateSketch, value, evaluationCase)
        }
      },
      batch.length,
    ],
    [
      'query',
      () => {
        let sink = 0

        for (const value of batch) {
          sink += competitorQuery(querySketch, value, evaluationCase)
        }

        if (sink === Number.NEGATIVE_INFINITY) {
          throw new Error('unreachable evaluation sink')
        }
      },
      batch.length,
    ],
  ]

  return operations.map(([operation, invoke, count]) =>
    rawRecord(
      options,
      evaluationCase,
      'bloom-filters',
      evaluationCase.baseline.classification,
      operation,
      evaluationMeasurementMetadata(evaluationCase.family, operation),
      timeOperation(invoke, count, timingInvocations(evaluationCase, operation)),
      accuracy,
      memory,
    ),
  )
}

export function collectContendersInSeededOrder<Result>(
  caseIndex: number,
  collectKnotkit: () => Result[],
  collectCompetitor: () => Result[],
): Result[] {
  let order = Math.imul(caseIndex + 7, 0x9e37_79b1) >>> 0
  order ^= order << 13
  order ^= order >>> 17
  order ^= order << 5
  return (order >>> 0) % 2 === 0
    ? [...collectKnotkit(), ...collectCompetitor()]
    : [...collectCompetitor(), ...collectKnotkit()]
}

export function collectRuntimeEvaluation(options: RuntimeEvaluationOptions): EvaluationRawRecord[] {
  return EVALUATION_CASES.flatMap((evaluationCase, index) =>
    collectContendersInSeededOrder(
      index,
      () => collectKnotkitCase(options, evaluationCase),
      () => collectCompetitorCase(options, evaluationCase),
    ),
  )
}

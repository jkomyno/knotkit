import { SCALAR_KINDS, SKETCH_KINDS } from 'knotkit/scalar-sketch'

export const EVALUATION_FAMILIES: typeof SKETCH_KINDS = SKETCH_KINDS

export const EVALUATION_SCALAR_KINDS: typeof SCALAR_KINDS = SCALAR_KINDS

export const EVALUATION_CASE_SCOPE = {
  dataset: 'deterministic-mixed-v1',
  seed: '7',
  inputSize: 256,
  batchSize: 32,
} as const

export const BLOOM_ACCURACY_ABSENT_QUERIES = 4096
export const BLOOM_ACCURACY_ABSENT_OFFSET = 10_000
export const EVALUATION_ACCURACY_REPETITIONS = 32

export interface MinHashAccuracyOverlap {
  readonly leftSize: number
  readonly rightSize: number
  readonly shared: number
  readonly jaccard: number
}

export const MINHASH_ACCURACY_OVERLAPS: readonly MinHashAccuracyOverlap[] = [64, 128, 192].map((shared) => {
  const size = (EVALUATION_CASE_SCOPE.inputSize + shared) / 2

  return { leftSize: size, rightSize: size, shared, jaccard: shared / (size + size - shared) }
})

export function accuracyRepetitionOffset(repetitionIndex: number): number {
  return repetitionIndex * EVALUATION_CASE_SCOPE.inputSize
}

export type EvaluationFamily = (typeof EVALUATION_FAMILIES)[number]
export type EvaluationScalarKind = (typeof EVALUATION_SCALAR_KINDS)[number]
export type EvaluationRuntime = 'bun' | 'webview'
export type BaselineClassification = 'qualifying-pure-javascript' | 'contextual' | 'unavailable'

export interface EvaluationCase {
  readonly id: string
  readonly family: EvaluationFamily
  readonly scalarKind: EvaluationScalarKind
  readonly seed: '7'
  readonly inputSize: 256
  readonly batchSize: 32
  readonly runtimeCoverage: readonly ['bun', 'webview']
  readonly accuracy: {
    readonly metric: 'false-positive-rate' | 'relative-error' | 'normalized-overestimate' | 'absolute-error'
    readonly targetMaximum: number
  }
  readonly configuration: string
  readonly baseline: {
    readonly package: 'bloom-filters'
    readonly version: '3.0.4'
    readonly classification: BaselineClassification
    readonly reason: string
  }
  readonly browserWorkload: {
    readonly distribution: 'deterministic-mixed-v1'
    readonly mainThread: true
    readonly coldPath: 'construction'
    readonly warmPath: 'update-and-query'
    readonly budgetMilliseconds: 250
    readonly productionBundleArtifact: 'vite-esm-browser-bundle'
  }
}

export type EvaluationScalarValue = string | Uint8Array | number | bigint

const runtimeCoverage = ['bun', 'webview'] as const
const browserWorkload = {
  distribution: 'deterministic-mixed-v1',
  mainThread: true,
  coldPath: 'construction',
  warmPath: 'update-and-query',
  budgetMilliseconds: 250,
  productionBundleArtifact: 'vite-esm-browser-bundle',
} as const

function accuracyFor(family: EvaluationFamily): EvaluationCase['accuracy'] {
  switch (family) {
    case 'split-block-bloom-filter':
      return { metric: 'false-positive-rate', targetMaximum: 0.03 }
    case 'hyperloglog':
      return { metric: 'relative-error', targetMaximum: 0.12 }
    case 'count-min-sketch':
      return { metric: 'normalized-overestimate', targetMaximum: 0.02 }
    case 'minhash':
      return { metric: 'absolute-error', targetMaximum: 0.18 }
  }
}

function configurationFor(family: EvaluationFamily): string {
  switch (family) {
    case 'split-block-bloom-filter':
      return 'expectedEntries=256,targetFalsePositiveProbability=0.01'
    case 'hyperloglog':
      return 'precision=10,registerCount=1024'
    case 'count-min-sketch':
      return 'epsilon=0.01,confidence=0.99,width=512,depth=5'
    case 'minhash':
      return 'signatureSize=128'
  }
}

function baselineFor(family: EvaluationFamily, scalarKind: EvaluationScalarKind): EvaluationCase['baseline'] {
  if (family === 'minhash') {
    return {
      package: 'bloom-filters',
      version: '3.0.4',
      classification: 'contextual',
      reason:
        'Its MinHash factory generates an unseeded numeric-only hash schedule, so it cannot match the frozen v1 schedule.',
    }
  }

  return {
    package: 'bloom-filters',
    version: '3.0.4',
    classification: 'qualifying-pure-javascript',
    reason:
      scalarKind === 'string' || scalarKind === 'bytes'
        ? 'The package accepts this scalar representation directly and includes xxhashjs in the timed operation.'
        : 'The adapter uses a canonical little-endian ArrayBuffer inside the timed operation; hashing remains pure JavaScript.',
  }
}

export const EVALUATION_CASES: readonly EvaluationCase[] = EVALUATION_FAMILIES.flatMap((family) =>
  EVALUATION_SCALAR_KINDS.map((scalarKind) => ({
    id: `${family}/${scalarKind}/default-v1`,
    family,
    scalarKind,
    seed: EVALUATION_CASE_SCOPE.seed,
    inputSize: EVALUATION_CASE_SCOPE.inputSize,
    batchSize: EVALUATION_CASE_SCOPE.batchSize,
    runtimeCoverage,
    accuracy: accuracyFor(family),
    configuration: configurationFor(family),
    baseline: baselineFor(family, scalarKind),
    browserWorkload,
  })),
)

export function createScalarStream(scalarKind: EvaluationScalarKind, size = 256, offset = 0): EvaluationScalarValue[] {
  return Array.from({ length: size }, (_, index) => {
    const value = (index + offset) >>> 0

    switch (scalarKind) {
      case 'string':
        return `scalar-sketch-${value.toString(16).padStart(8, '0')}`
      case 'bytes':
        return Uint8Array.of(value, value >>> 8, value >>> 16, value >>> 24)
      case 'uint32':
        return value
      case 'uint64':
        return (BigInt(value) << 32n) | BigInt((value ^ 0x9e37_79b9) >>> 0)
    }
  })
}

export function evaluationCase(family: EvaluationFamily, scalarKind: EvaluationScalarKind): EvaluationCase {
  const value = EVALUATION_CASES.find((candidate) => candidate.family === family && candidate.scalarKind === scalarKind)

  if (value === undefined) {
    throw new Error(`Missing evaluation case for ${family}/${scalarKind}`)
  }

  return value
}

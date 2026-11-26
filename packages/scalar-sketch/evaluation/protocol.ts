import type {
  BaselineClassification,
  EvaluationCase,
  EvaluationFamily,
  EvaluationRuntime,
  EvaluationScalarKind,
  MinHashAccuracyOverlap,
} from './cases.ts'
import {
  BLOOM_ACCURACY_ABSENT_QUERIES,
  EVALUATION_ACCURACY_REPETITIONS,
  MINHASH_ACCURACY_OVERLAPS,
  accuracyRepetitionOffset,
} from './cases.ts'

export const EVALUATION_SCHEMA_VERSION = 3 as const
export const EVALUATION_WARMUP_REPETITIONS = 10 as const
export const EVALUATION_MEASURED_REPETITIONS = 7 as const
export const EVALUATION_BATCH_INVOCATIONS_PER_SAMPLE = 64 as const
export const EVALUATION_SCALAR_INVOCATIONS_PER_SAMPLE = 512 as const
export const EVALUATION_MINHASH_CONSTRUCTION_INVOCATIONS_PER_SAMPLE = 16 as const
export const EVALUATION_MATERIALITY_FLOOR = 0.1 as const
export const EVALUATION_REPEATABILITY_FLOOR = 0.35 as const

const ACCURACY_COMPARISON_ULPS = 8

export type EvaluationOperation = 'construction' | 'update' | 'query' | 'merge' | 'reduce' | 'serialize' | 'restore'

export type EvaluationHashCost = 'included' | 'excluded' | 'not-applicable'

export interface EvaluationEnvironment {
  readonly os: string
  readonly cpu: string
  readonly logicalCores: number
  readonly memoryBytes: number | null
  readonly powerPolicy: string
  readonly runtimeVersion: string
  readonly engine: string
}

export interface BloomAccuracyCounts {
  readonly falsePositives: number
  readonly absentQueries: number
}

export interface AccuracyRepetition {
  readonly index: number
  readonly offset: number
  readonly overlap?: number
}

interface AccuracySummary {
  readonly observed: number
  readonly sampleSize: number
  readonly repetitions: number
  readonly median: number
  readonly worstRepetition: AccuracyRepetition
  readonly bloomCounts?: BloomAccuracyCounts
}

export interface EvaluationAccuracy extends AccuracySummary {
  readonly metric: EvaluationCase['accuracy']['metric']
  readonly targetMaximum: number
  readonly admitted: boolean
  readonly elapsedMilliseconds: number
  readonly drawErrors: readonly number[]
}

export interface EvaluationRawRecord {
  readonly schemaVersion: typeof EVALUATION_SCHEMA_VERSION
  readonly caseId: string
  readonly family: EvaluationFamily
  readonly scalarKind: EvaluationScalarKind
  readonly runtime: EvaluationRuntime
  readonly environment: EvaluationEnvironment
  readonly implementation: 'knotkit' | 'bloom-filters'
  readonly implementationRevision: string
  readonly baselineClassification: BaselineClassification
  readonly operation: EvaluationOperation
  readonly configuration: string
  readonly dataset: string
  readonly seed: string
  readonly sampleUnit: 'nanoseconds-per-operation'
  readonly samples: readonly number[]
  readonly median: number
  readonly uncertainty: {
    readonly method: 'median-absolute-deviation'
    readonly value: number
  }
  readonly accuracy: EvaluationAccuracy
  readonly memory: {
    readonly typedStateBytes: number
    readonly serializedBytes: number
    readonly bundleBytes: number
    readonly observedHeapDeltaBytes: number | null
    readonly unavailableReason?: string
  }
  readonly hashCost: EvaluationHashCost
  readonly timedBoundary: string
  readonly browserBudget: {
    readonly milliseconds: number
    readonly observedMilliseconds: number
    readonly met: boolean
  } | null
  readonly admitted: boolean
  readonly invalidReason: string | null
}

export interface EvaluationClaim {
  readonly id: string
  readonly scope: 'measured-evidence' | 'material-result' | 'fastest-in-pinned-case'
  readonly family: EvaluationFamily
  readonly scalarKind: EvaluationScalarKind
  readonly operation: EvaluationOperation
  readonly configuration: string
  readonly dataset: string
  readonly runtime: EvaluationRuntime
  readonly hardware: string
  readonly competitorRevision: string | null
  readonly metric: 'nanoseconds-per-operation'
  readonly uncertainty: string
  readonly admittedRawRecords: readonly string[]
  readonly statement: string
}

export interface EvaluationAccuracyClaim {
  readonly family: EvaluationFamily
  readonly runtime: EvaluationRuntime
  readonly metric: EvaluationAccuracy['metric']
  readonly targetMaximum: number
  readonly measured: number
  readonly sampleSize: number
  readonly falsePositives?: number
  readonly absentQueries?: number
  readonly repetitions: number
  readonly median: number
  readonly worstRepetition: AccuracyRepetition & { readonly scalarKind: EvaluationScalarKind }
  readonly overlaps?: readonly MinHashAccuracyOverlap[]
  readonly configuration: string
  readonly workload: string
  readonly rawRecords: readonly string[]
}

export interface EvaluationClaims {
  readonly accuracy: readonly EvaluationAccuracyClaim[]
  readonly timing: readonly EvaluationClaim[]
}

export function summarizeAccuracy(evaluationCase: EvaluationCase, drawErrors: readonly number[]): AccuracySummary {
  const overlaps = evaluationCase.family === 'minhash' ? MINHASH_ACCURACY_OVERLAPS : []
  const drawsPerRepetition = overlaps.length || 1
  const observed = Math.max(...drawErrors)
  const worstDraw = drawErrors.indexOf(observed)
  const index = Math.floor(worstDraw / drawsPerRepetition)
  const overlap = overlaps[worstDraw % drawsPerRepetition]?.jaccard
  const bloom = evaluationCase.family === 'split-block-bloom-filter'
  const queriesPerDraw = bloom
    ? BLOOM_ACCURACY_ABSENT_QUERIES
    : evaluationCase.family === 'count-min-sketch'
      ? evaluationCase.batchSize
      : 1

  return {
    observed,
    sampleSize: drawErrors.length * queriesPerDraw,
    repetitions: EVALUATION_ACCURACY_REPETITIONS,
    median: median(drawErrors),
    worstRepetition: { index, offset: accuracyRepetitionOffset(index), ...(overlap === undefined ? {} : { overlap }) },
    ...(bloom
      ? {
          bloomCounts: {
            falsePositives: observed * BLOOM_ACCURACY_ABSENT_QUERIES,
            absentQueries: BLOOM_ACCURACY_ABSENT_QUERIES,
          },
        }
      : {}),
  }
}

export function accuracyObservationsEqual(left: number, right: number): boolean {
  if (!Number.isFinite(left) || !Number.isFinite(right)) {
    return false
  }

  if (left === right) {
    return true
  }

  const scale = Math.max(1, Math.abs(left), Math.abs(right))

  return Math.abs(left - right) <= ACCURACY_COMPARISON_ULPS * Number.EPSILON * scale
}

export function median(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)

  return sorted.length % 2 === 0 ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2 : (sorted[middle] ?? 0)
}

export function medianAbsoluteDeviation(values: readonly number[]): number {
  const center = median(values)

  return median(values.map((value) => Math.abs(value - center)))
}

export function stableJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

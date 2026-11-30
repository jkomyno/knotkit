import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'bun:test'
import { admitEvaluationRecord, expectedHashCost, expectedTimedBoundary } from '../../evaluation/admission'
import { EVALUATION_ACCURACY_REPETITIONS, EVALUATION_CASES, evaluationCase } from '../../evaluation/cases'
import {
  assertRawEvaluationFileInventory,
  generateAccuracyClaims,
  generateClaims,
  renderEvaluationReport,
  sourceConfigFiles,
} from '../../evaluation/report'
import { EVALUATION_SCHEMA_VERSION, accuracyObservationsEqual } from '../../evaluation/protocol'
import type { EvaluationRawRecord } from '../../evaluation/protocol'
import {
  assertCompetitorMethods,
  collectContendersInSeededOrder,
  evaluationMeasurementMetadata,
  measureAccuracy,
} from '../../evaluation/runner'

function rawRecord(overrides: Partial<EvaluationRawRecord> = {}): EvaluationRawRecord {
  return {
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    caseId: 'split-block-bloom-filter/string/default-v1',
    family: 'split-block-bloom-filter',
    scalarKind: 'string',
    runtime: 'bun',
    environment: {
      os: 'test-os',
      cpu: 'test-cpu',
      logicalCores: 8,
      memoryBytes: 16_000_000_000,
      powerPolicy: 'test-controlled',
      runtimeVersion: 'test-runtime',
      engine: 'test-engine',
    },
    implementation: 'knotkit',
    implementationRevision: '@knotkit/scalar-sketch@0.1.0',
    baselineClassification: 'qualifying-pure-javascript',
    operation: 'update',
    configuration: 'expectedEntries=2048,targetFalsePositiveProbability=0.01',
    dataset: 'deterministic-v1/2048',
    seed: '7',
    sampleUnit: 'nanoseconds-per-operation',
    samples: [100, 101, 99, 100, 100],
    median: 100,
    uncertainty: { method: 'median-absolute-deviation', value: 1 },
    accuracy: {
      metric: 'false-positive-rate',
      observed: 8 / 4096,
      sampleSize: 32 * 4096,
      repetitions: 32,
      median: 8 / 4096,
      worstRepetition: { index: 0, offset: 0 },
      drawErrors: Array.from({ length: EVALUATION_ACCURACY_REPETITIONS }, () => 8 / 4096),
      targetMaximum: 0.02,
      admitted: true,
      elapsedMilliseconds: 1,
      bloomCounts: { falsePositives: 8, absentQueries: 4096 },
    },
    memory: { typedStateBytes: 2_560, serializedBytes: 2_624, bundleBytes: 18_000, observedHeapDeltaBytes: null },
    hashCost: 'included',
    timedBoundary: 'update method including scalar hashing',
    browserBudget: null,
    admitted: true,
    invalidReason: null,
    ...overrides,
  }
}

describe('publication evaluation contract', () => {
  it('allows only negligible floating-point noise in repeated accuracy observations', () => {
    expect(accuracyObservationsEqual(0.009, 0.009)).toBe(true)
    expect(accuracyObservationsEqual(0.1 + 0.2, 0.3)).toBe(true)
    expect(accuracyObservationsEqual(0.3, 0.300_000_000_001)).toBe(false)
  })

  it('includes the timed workspace dependency closure in the source digest inventory', async () => {
    const repositoryRoot = fileURLToPath(new URL('../../../..', import.meta.url)).replace(/\/+$/, '')
    const inventory = new Set((await sourceConfigFiles()).map((file) => file.slice(repositoryRoot.length + 1)))

    expect(inventory).toContain('packages/package.json')

    for (const packageName of ['hash', 'errors', 'wire']) {
      const packageRoot = `${repositoryRoot}/packages/${packageName}`
      const sourceFiles: string[] = []

      for (const name of await readdir(`${packageRoot}/src`, { recursive: true })) {
        if (name.endsWith('.ts')) {
          sourceFiles.push(`packages/${packageName}/src/${name}`)
        }
      }

      for (const sourceFile of sourceFiles) {
        expect(inventory).toContain(sourceFile)
      }
    }
  })

  it('names all 16 family and scalar cells with pinned admission metadata', () => {
    expect(EVALUATION_CASES).toHaveLength(16)
    expect(new Set(EVALUATION_CASES.map(({ id }) => id)).size).toBe(16)

    for (const testCase of EVALUATION_CASES) {
      expect(testCase.runtimeCoverage).toEqual(['bun', 'webview'])
      expect(testCase.accuracy.targetMaximum).toBeGreaterThan(0)
      expect(testCase.browserWorkload.budgetMilliseconds).toBeGreaterThan(0)
      expect(testCase.baseline.package).toBe('bloom-filters')
      expect(testCase.baseline.version).toBe('3.0.4')
      expect(testCase.baseline.classification).toMatch(/^(qualifying-pure-javascript|contextual|unavailable)$/)
    }
  })

  it('rejects failed accuracy and unmatched timed boundaries before timing', () => {
    expect(
      admitEvaluationRecord(
        rawRecord({
          accuracy: {
            ...rawRecord().accuracy,
            observed: 0.03,
            admitted: false,
          },
        }),
      ),
    ).toMatchObject({ admitted: false })
    expect(admitEvaluationRecord(rawRecord({ hashCost: 'excluded' }))).toMatchObject({
      admitted: false,
      invalidReason: expect.stringContaining('hash'),
    })
    expect(admitEvaluationRecord(rawRecord({ timedBoundary: 'pre-hashed updates only' }))).toMatchObject({
      admitted: false,
      invalidReason: expect.stringContaining('timed boundary'),
    })
  })

  it('rejects an over-budget Bun.WebView main-thread workload', () => {
    expect(
      admitEvaluationRecord(
        rawRecord({
          runtime: 'webview',
          browserBudget: { milliseconds: 250, observedMilliseconds: 251, met: false },
        }),
      ),
    ).toMatchObject({
      admitted: false,
      invalidReason: expect.stringContaining('browser workload'),
    })
  })

  it('checks runner measurement declarations against independent family admission policy', () => {
    for (const family of ['split-block-bloom-filter', 'hyperloglog', 'count-min-sketch', 'minhash'] as const) {
      const measurement = evaluationMeasurementMetadata(family, 'query')

      expect(measurement).toEqual({
        hashCost: expectedHashCost(family, 'query'),
        timedBoundary: expectedTimedBoundary(family, 'query'),
      })
      expect(admitEvaluationRecord(rawRecord({ family, operation: 'query', ...measurement }))).toMatchObject({
        admitted: true,
        invalidReason: null,
      })
    }

    const hllQuery = evaluationMeasurementMetadata('hyperloglog', 'query')

    expect(
      admitEvaluationRecord(
        rawRecord({ family: 'hyperloglog', operation: 'query', ...hllQuery, hashCost: 'included' }),
      ),
    ).toMatchObject({ admitted: false, invalidReason: expect.stringContaining('hash') })
  })

  it.each([
    ['split-block-bloom-filter', 'add'],
    ['split-block-bloom-filter', 'has'],
    ['hyperloglog', 'update'],
    ['hyperloglog', 'count'],
    ['count-min-sketch', 'update'],
    ['count-min-sketch', 'count'],
  ] as const)('rejects a malformed %s competitor missing %s()', (family, missingMethod) => {
    const malformed = {
      add: (): void => {},
      has: (): boolean => false,
      update: (): void => {},
      count: (): number => 0,
      [missingMethod]: undefined,
    }

    expect(() => assertCompetitorMethods(malformed, family)).toThrow(`missing ${missingMethod}()`)
  })

  it('invokes collectors in the seeded contender order', () => {
    const calls: string[] = []
    const collectKnotkit = (): string[] => {
      calls.push('knotkit')
      return ['knotkit-record']
    }
    const collectCompetitor = (): string[] => {
      calls.push('competitor')
      return ['competitor-record']
    }

    expect(collectContendersInSeededOrder(0, collectKnotkit, collectCompetitor)).toEqual([
      'knotkit-record',
      'competitor-record',
    ])
    expect(calls).toEqual(['knotkit', 'competitor'])

    calls.length = 0
    expect(collectContendersInSeededOrder(1, collectKnotkit, collectCompetitor)).toEqual([
      'competitor-record',
      'knotkit-record',
    ])
    expect(calls).toEqual(['competitor', 'knotkit'])
  })

  it('suppresses a fastest claim while retaining a material competitor win and crossover', () => {
    const records = [
      rawRecord(),
      rawRecord({
        implementation: 'bloom-filters',
        implementationRevision: 'bloom-filters@3.0.4',
        median: 75,
        samples: [74, 75, 75, 76, 75],
      }),
      rawRecord({ operation: 'query', median: 70, samples: [69, 70, 70, 71, 70] }),
      rawRecord({
        implementation: 'bloom-filters',
        implementationRevision: 'bloom-filters@3.0.4',
        operation: 'query',
        median: 100,
        samples: [99, 100, 100, 101, 100],
      }),
    ]
    const claims = generateClaims(records, records)
    const report = renderEvaluationReport(records, { accuracy: [], timing: claims })

    expect(claims).not.toContainEqual(expect.objectContaining({ scope: expect.stringContaining('fastest') }))
    expect(report).toContain('bloom-filters@3.0.4')
    expect(report).toContain('competitor win')
    expect(report).toContain('crossover')
  })

  it('publishes the largest observed accuracy error even when the timing record is rejected', () => {
    const passing = rawRecord({ operation: 'query' })
    const failing = rawRecord({
      caseId: 'split-block-bloom-filter/bytes/default-v1',
      scalarKind: 'bytes',
      operation: 'query',
      accuracy: {
        ...passing.accuracy,
        observed: 164 / 4096,
        admitted: false,
        median: 164 / 4096,
        worstRepetition: { index: 7, offset: 1792 },
        drawErrors: Array.from({ length: EVALUATION_ACCURACY_REPETITIONS }, (_, index) =>
          index >= 7 && index <= 23 ? 164 / 4096 : 8 / 4096,
        ),
        bloomCounts: { falsePositives: 164, absentQueries: 4096 },
      },
      admitted: false,
    })
    const records = [passing, failing]
    const accuracy = generateAccuracyClaims(records)

    expect(accuracy).toEqual([
      expect.objectContaining({
        measured: 164 / 4096,
        targetMaximum: 0.02,
        sampleSize: 32 * 4096,
        repetitions: 32,
        median: 8 / 4096,
        worstRepetition: { scalarKind: 'bytes', index: 7, offset: 1792 },
        falsePositives: 164,
        absentQueries: 4096,
        rawRecords: [
          'raw/bun.json#split-block-bloom-filter/bytes/default-v1|knotkit|query',
          'raw/bun.json#split-block-bloom-filter/string/default-v1|knotkit|query',
        ],
      }),
    ])
    expect(renderEvaluationReport(records, { accuracy, timing: [] })).toContain('**MISSED TARGET**')
  })

  it('builds a fresh cardinality sketch for each disjoint window and admits by the maximum error', () => {
    const offsets: number[] = []
    const accuracy = measureAccuracy(
      {
        uint32HyperLogLog: () => {
          const values: number[] = []

          return {
            update: (value: number) => values.push(value),
            estimate: () => {
              const first = Math.min(...values)

              expect(values).toEqual(Array.from({ length: 256 }, (_, index) => first + index))
              offsets.push(first)
              return first === 31 * 256 ? 320 : values.length
            },
          }
        },
      },
      evaluationCase('hyperloglog', 'uint32'),
    )

    expect(offsets).toEqual(Array.from({ length: 32 }, (_, index) => index * 256))
    expect(accuracy).toMatchObject({
      observed: 0.25,
      median: 0,
      sampleSize: 32,
      repetitions: 32,
      worstRepetition: { index: 31, offset: 7936 },
      admitted: false,
    })
  })

  it('measures three exact MinHash overlaps within each disjoint window and identifies the worst draw', () => {
    const draws: [number, number][] = []
    const accuracy = measureAccuracy(
      {
        uint32MinHash: () => ({
          signatureSize: 128,
          reduce: (size: number) => {
            expect(size).toBe(128)
            const values = new Set<number>()

            return {
              values,
              update: (value: number) => values.add(value),
              similarity: (other: { readonly values: Set<number> }) => {
                const union = new Set([...values, ...other.values])
                const offset = Math.min(...union)
                const jaccard = (values.size + other.values.size - union.size) / union.size

                expect([...union].toSorted((left, right) => left - right)).toEqual(
                  Array.from({ length: 256 }, (_, index) => offset + index),
                )
                draws.push([offset, jaccard])
                return offset === 31 * 256 && jaccard === 0.75 ? 0.5 : jaccard
              },
            }
          },
        }),
      },
      evaluationCase('minhash', 'uint32'),
    )

    expect(draws).toEqual<unknown>(
      Array.from({ length: 32 }, (_, index) => [0.25, 0.5, 0.75].map((ratio) => [index * 256, ratio])).flat(),
    )
    expect(accuracy).toMatchObject({
      observed: 0.25,
      median: 0,
      sampleSize: 96,
      repetitions: 32,
      worstRepetition: { index: 31, offset: 7936, overlap: 0.75 },
      admitted: false,
    })
    expect(
      generateAccuracyClaims([rawRecord({ family: 'minhash', scalarKind: 'uint32', operation: 'query', accuracy })]),
    ).toEqual([
      expect.objectContaining({
        worstRepetition: { scalarKind: 'uint32', index: 31, offset: 7936, overlap: 0.75 },
        overlaps: [
          { leftSize: 160, rightSize: 160, shared: 64, jaccard: 0.25 },
          { leftSize: 192, rightSize: 192, shared: 128, jaccard: 0.5 },
          { leftSize: 224, rightSize: 224, shared: 192, jaccard: 0.75 },
        ],
      }),
    ])
  })

  it('labels serialized and bundle byte columns as non-like-for-like evidence', () => {
    const report = renderEvaluationReport([rawRecord()], { accuracy: [], timing: [] })

    expect(report).toContain(
      'Serialized bytes are not like-for-like: Knotkit records canonical binary v1, while `bloom-filters` records UTF-8 JSON from `saveAsJSON()`.',
    )
    expect(report).toContain(
      'Bundle bytes are not like-for-like: Knotkit bundles workspace source through `@knotkit/source`, while `bloom-filters` bundles selected published distribution modules.',
    )
    expect(report).toContain('Neither byte column supports an efficiency claim.')
  })

  it('rejects raw JSON files omitted from the evaluation manifest', () => {
    const files = {
      'raw/bun.json': 'bun-digest',
      'raw/webview.json': 'webview-digest',
      'report.md': 'report-digest',
    }

    expect(() => assertRawEvaluationFileInventory(files, ['bun.json', 'webview.json'])).not.toThrow()
    expect(() => assertRawEvaluationFileInventory(files, ['bun.json', 'webview.json', 'unexpected.json'])).toThrow(
      'Unexpected raw evaluation files: unexpected.json',
    )
  })

  it('generates claims and reports deterministically', () => {
    const records = [rawRecord()]

    expect(generateClaims(records, records)).toEqual(generateClaims(structuredClone(records), structuredClone(records)))
    expect(renderEvaluationReport(records, { accuracy: [], timing: generateClaims(records, records) })).toBe(
      renderEvaluationReport(structuredClone(records), {
        accuracy: [],
        timing: generateClaims(structuredClone(records), structuredClone(records)),
      }),
    )
  })

  it('suppresses a comparison when the controlled rerun reverses the winner', () => {
    const primary = [
      rawRecord(),
      rawRecord({
        implementation: 'bloom-filters',
        implementationRevision: 'bloom-filters@3.0.4',
        median: 75,
        samples: [74, 75, 75, 76, 75],
      }),
    ]
    const repeated = [
      rawRecord({ median: 75, samples: [74, 75, 75, 76, 75] }),
      rawRecord({
        implementation: 'bloom-filters',
        implementationRevision: 'bloom-filters@3.0.4',
        median: 100,
        samples: [99, 100, 100, 101, 100],
      }),
    ]

    expect(generateClaims(primary, repeated)).toEqual([])
  })
})

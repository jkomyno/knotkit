import * as knotkit from '@knotkit/scalar-sketch'
import { commands } from 'vitest/browser'
import { describe, expect, it } from 'vitest'
import { EVALUATION_OUTPUT_RELATIVE, stableJson } from './protocol.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import { BLOOM_FILTERS_API } from './competitor.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

declare const EVALUATION_CPU: string
declare const EVALUATION_LOGICAL_CORES: number
declare const EVALUATION_MEMORY_BYTES: number
declare const KNOTKIT_BUNDLE_BYTES: number
declare const BLOOM_FILTERS_BUNDLE_BYTES: number
declare const EVALUATION_REPEAT: boolean

describe('Chromium publication evaluation', () => {
  it('runs every admitted case and retains raw samples', async () => {
    const records = collectRuntimeEvaluation({
      runtime: 'chromium',
      environment: {
        os: navigator.platform,
        cpu: EVALUATION_CPU,
        logicalCores: EVALUATION_LOGICAL_CORES,
        memoryBytes: EVALUATION_MEMORY_BYTES,
        powerPolicy: 'AC power; system performance policy not independently pinned',
        runtimeVersion: navigator.userAgent,
        engine: navigator.userAgent.match(/Chrome\/[^ ]+/)?.[0] ?? 'Chromium version unavailable',
      },
      knotkit: knotkit as unknown as RuntimeEvaluationOptions['knotkit'],
      bloomFilters: BLOOM_FILTERS_API,
      bundleBytes: {
        knotkit: KNOTKIT_BUNDLE_BYTES,
        'bloom-filters': BLOOM_FILTERS_BUNDLE_BYTES,
      },
    })
    expect(records.filter((record) => record.implementation === 'knotkit')).toHaveLength(16 * 7)
    expect(records.every((record) => record.samples.length === 7)).toBe(true)
    await commands.writeFile(
      `../../${EVALUATION_OUTPUT_RELATIVE}/raw/${EVALUATION_REPEAT ? 'repeat-chromium' : 'chromium'}.json`,
      stableJson(records),
    )
  })
})

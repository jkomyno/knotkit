import * as main from '@knotkit/scalar-sketch'
import * as wire from '@knotkit/scalar-sketch/wire'
import { BLOOM_FILTERS_API } from './competitor.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

declare const EVALUATION_REPEAT: boolean
declare const KNOTKIT_BUNDLE_BYTES: number
declare const BLOOM_FILTERS_BUNDLE_BYTES: number

const records = collectRuntimeEvaluation({
  runtime: 'webview',
  environment: {
    os: navigator.platform,
    cpu: 'unavailable in WebView',
    logicalCores: navigator.hardwareConcurrency,
    memoryBytes: null,
    powerPolicy: 'AC power; system performance policy not independently pinned',
    runtimeVersion: navigator.userAgent,
    engine: navigator.userAgent,
  },
  knotkit: { ...main, ...wire } as unknown as RuntimeEvaluationOptions['knotkit'],
  bloomFilters: BLOOM_FILTERS_API,
  bundleBytes: {
    knotkit: KNOTKIT_BUNDLE_BYTES,
    'bloom-filters': BLOOM_FILTERS_BUNDLE_BYTES,
  },
})

console.info('knotkit-evaluation-complete', JSON.stringify({ repeat: EVALUATION_REPEAT, records }))

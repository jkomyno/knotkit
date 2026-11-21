import * as main from 'knotkit/scalar-sketch'
import * as wire from 'knotkit/scalar-sketch/wire'
import { BLOOM_FILTERS_API } from './competitor.ts'
import type { EvaluationEnvironment } from './protocol.ts'
import { collectRuntimeEvaluation } from './runner.ts'
import type { RuntimeEvaluationOptions } from './runner.ts'

declare const EVALUATION_REPEAT: boolean
declare const EVALUATION_MACHINE: Omit<EvaluationEnvironment, 'runtimeVersion' | 'engine'>
declare const KNOTKIT_REVISION: string
declare const KNOTKIT_BUNDLE_BYTES: number
declare const BLOOM_FILTERS_BUNDLE_BYTES: number

const records = collectRuntimeEvaluation({
  runtime: 'webview',
  knotkitRevision: KNOTKIT_REVISION,
  environment: {
    ...EVALUATION_MACHINE,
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

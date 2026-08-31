import { readFileSync } from 'node:fs'
import { cpus, totalmem } from 'node:os'
import { resolve } from 'node:path'
import { playwright } from '@vitest/browser-playwright'
import { defaultClientConditions } from 'vite'
import { defineConfig } from 'vitest/config'
import type { EvaluationRawRecord } from './evaluation/protocol.ts'
import { EVALUATION_OUTPUT_RELATIVE } from './evaluation/protocol.ts'

const nodeRecords = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../', EVALUATION_OUTPUT_RELATIVE, 'raw/node.json'), 'utf8'),
) as EvaluationRawRecord[]

export default defineConfig({
  optimizeDeps: {
    include: [
      'bloom-filters/dist/bloom/bloom-filter.js',
      'bloom-filters/dist/sketch/count-min-sketch.js',
      'bloom-filters/dist/sketch/hyperloglog.js',
    ],
  },
  define: {
    EVALUATION_CPU: JSON.stringify(cpus()[0]?.model ?? 'unknown CPU'),
    EVALUATION_LOGICAL_CORES: JSON.stringify(cpus().length),
    EVALUATION_MEMORY_BYTES: JSON.stringify(totalmem()),
    KNOTKIT_BUNDLE_BYTES: JSON.stringify(
      nodeRecords.find((record) => record.implementation === 'knotkit')?.memory.bundleBytes ?? 0,
    ),
    BLOOM_FILTERS_BUNDLE_BYTES: JSON.stringify(
      nodeRecords.find((record) => record.implementation === 'bloom-filters')?.memory.bundleBytes ?? 0,
    ),
    EVALUATION_REPEAT: JSON.stringify(process.env['EVALUATION_REPEAT'] === '1'),
  },
  resolve: {
    conditions: ['@knotkit/source', ...defaultClientConditions],
  },
  test: {
    name: 'evaluation-chromium',
    include: ['evaluation/browser.ts'],
    testTimeout: 60_000,
    browser: {
      enabled: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
      headless: true,
    },
  },
})

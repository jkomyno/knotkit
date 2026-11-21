import { defineConfig } from 'vitest/config'
import { baseBenchmarkConfig, baseResolveConfig, baseTestConfig } from '../vitest.config.base.ts'

const INTEGRATION_TIMEOUT_MS = 20_000

export default defineConfig({
  test: {
    projects: [
      {
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'unit',
          include: ['*/__tests__/unit/**/*.test.ts'],
          benchmark: { ...baseBenchmarkConfig, include: [] },
        },
      },
      {
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'integration',
          include: ['*/__tests__/integration/**/*.test.ts'],
          testTimeout: INTEGRATION_TIMEOUT_MS,
          benchmark: { ...baseBenchmarkConfig, include: [] },
        },
      },
      {
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'bench',
          include: [],
          benchmark: {
            ...baseBenchmarkConfig,
            include: ['*/__tests__/bench/**/*.bench.ts'],
            retainSamples: baseBenchmarkConfig.retainSamples && process.env['KNOTKIT_BENCH_SUMMARY'] !== '1',
          },
        },
      },
    ],
  },
})

import { defineConfig } from 'vitest/config'
import { baseBenchmarkConfig, baseResolveConfig, baseTestConfig, srcAlias } from '../../vitest.config.base.ts'

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: srcAlias(import.meta.url) },
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'unit',
          include: ['__tests__/unit/**/*.test.ts'],
          benchmark: { ...baseBenchmarkConfig, include: [] },
        },
      },
      {
        resolve: { alias: srcAlias(import.meta.url) },
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'dataset',
          include: ['__tests__/dataset/**/*.test.ts'],
          testTimeout: 600_000,
          hookTimeout: 600_000,
          benchmark: { ...baseBenchmarkConfig, include: [] },
        },
      },
      {
        resolve: { alias: srcAlias(import.meta.url) },
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'bench',
          include: [],
          benchmark: { ...baseBenchmarkConfig, include: ['__tests__/bench/**/*.bench.ts'] },
        },
      },
    ],
  },
})

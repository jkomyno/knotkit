import { defineConfig } from 'vitest/config'
import { baseResolveConfig, baseTestConfig, srcAlias } from '../../vitest.config.base.ts'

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
          testTimeout: 30_000,
          benchmark: { include: [] },
        },
      },
      {
        resolve: { alias: srcAlias(import.meta.url) },
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'dataset',
          include: ['__tests__/dataset/**/*.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 60_000,
          benchmark: { include: [] },
        },
      },
      {
        resolve: { alias: srcAlias(import.meta.url) },
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'bench',
          include: [],
          benchmark: { include: ['__tests__/bench/**/*.bench.ts'] },
        },
      },
    ],
  },
})

import { defineConfig } from 'vitest/config'
import { baseResolveConfig, baseTestConfig, srcAlias } from '../../vitest.config.base'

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
          benchmark: {
            include: [],
          },
        },
      },
      {
        resolve: { alias: srcAlias(import.meta.url) },
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'bench',
          include: [],
          benchmark: {
            include: ['__tests__/bench/**/*.bench.ts'],
          },
        },
      },
      {
        resolve: { alias: srcAlias(import.meta.url) },
        ssr: { resolve: baseResolveConfig },
        test: {
          ...baseTestConfig,
          name: 'runtime-node',
          include: ['__tests__/runtime/node.test.ts'],
        },
      },
    ],
  },
})

import { playwright } from '@vitest/browser-playwright'
import { defaultClientConditions } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    conditions: ['@knotkit/source', ...defaultClientConditions],
  },
  test: {
    name: 'runtime-chromium',
    include: ['__tests__/runtime/browser.test.ts'],
    browser: {
      enabled: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
      headless: true,
    },
  },
})

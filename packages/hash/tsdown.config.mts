import { defineConfig } from 'tsdown'
import { baseConfig, wireEntryConfig } from '../../tsdown.config.base.ts'

export default defineConfig({
  ...baseConfig,
  ...wireEntryConfig,
  tsconfig: 'tsconfig.build.json',
})

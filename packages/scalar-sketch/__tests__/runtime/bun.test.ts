import { describe, test } from 'bun:test'
import { runtimeCases } from './cases'

describe('Bun runtime v2 determinism', () => {
  for (const runtimeCase of runtimeCases) {
    test(runtimeCase.name, () => runtimeCase.run('bun'))
  }
})

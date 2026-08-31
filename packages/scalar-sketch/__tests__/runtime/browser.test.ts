import { describe, expect, it } from 'vitest'
import { runtimeCases } from './cases'

describe('Chromium runtime determinism', () => {
  it.each(runtimeCases)('$name', (runtimeCase) => {
    expect(() => runtimeCase.run('chromium')).not.toThrow()
  })
})

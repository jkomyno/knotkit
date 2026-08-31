import { describe, expect, it } from 'vitest'
import { runtimeCases } from './cases'

describe('Node.js runtime determinism', () => {
  it.each(runtimeCases)('$name', (runtimeCase) => {
    expect(() => runtimeCase.run('node')).not.toThrow()
  })
})

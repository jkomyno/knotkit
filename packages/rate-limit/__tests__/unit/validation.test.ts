import { describe, expect, it } from 'bun:test'
import { assertExactProducts, assertWeight, assertWhenFull } from '../../src/internal/validation'
import { captureError, INVALID_WEIGHTS, invalidInput } from './helpers/harness'

const ONE_MINUTE = 60_000

describe('assertWeight', () => {
  it('accepts a positive safe integer', () => {
    expect(assertWeight(1)).toBe(1)
    expect(assertWeight(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('rejects every value that is not a positive safe integer, naming the argument and the value', () => {
    for (const weight of [...INVALID_WEIGHTS, Number.POSITIVE_INFINITY]) {
      const error = captureError(() => assertWeight(weight))

      expect(error).toEqual(invalidInput('INVALID_WEIGHT'))
      expect(String((error as Error).message)).toContain('weight')
      expect(String((error as Error).message)).toContain(String(weight))
    }
  })
})

describe('assertWhenFull', () => {
  it('accepts each settled table-full choice', () => {
    expect(assertWhenFull('refuse')).toBe('refuse')
    expect(assertWhenFull('allow-untracked')).toBe('allow-untracked')
  })

  it('rejects anything else, naming the choices it accepts', () => {
    const error = captureError(() => assertWhenFull('admit' as 'refuse'))

    expect(error).toEqual(invalidInput('INVALID_WHEN_FULL'))
    expect(String((error as Error).message)).toContain('allow-untracked')
  })
})

describe('assertExactProducts', () => {
  it('accepts a capacity and window whose largest product stays exact', () => {
    expect(() => assertExactProducts(1_000_000, ONE_MINUTE)).not.toThrow()
  })
})

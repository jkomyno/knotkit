import { describe, expect, it } from 'bun:test'
import { regularizedGammaLower, regularizedGammaUpper } from '../../src/internal/special/incomplete-gamma'
import fixtures from '../fixtures/reference-values.json'

import { tailError } from '../support/accuracy'

describe('regularizedGammaLower', () => {
  it.each(fixtures.kernel.incompleteGamma)('preserves the lower tail at shape %s and x %s', (a, x, lower) => {
    const shape = Number(a)

    expect(tailError(regularizedGammaLower(shape, Number(x)), Number(lower))).toBeLessThanOrEqual(
      shape >= 1e3 ? 1e-10 : 1e-12,
    )
  })
})

describe('regularizedGammaUpper', () => {
  it.each(fixtures.kernel.incompleteGamma)('preserves the upper tail at shape %s and x %s', (a, x, _lower, upper) => {
    const shape = Number(a)

    expect(tailError(regularizedGammaUpper(shape, Number(x)), Number(upper))).toBeLessThanOrEqual(
      shape >= 1e3 ? 1e-10 : 1e-12,
    )
  })
})

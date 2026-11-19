import { regularizedBetaLower, regularizedBetaUpper } from '../../src/internal/special/incomplete-beta'
import fixtures from '../fixtures/reference-values.json'

import { tailError } from '../support/accuracy'

describe('regularizedBetaLower', () => {
  it.each(fixtures.kernel.incompleteBeta)('preserves the lower tail for shapes %s and %s at %s', (a, b, x, lower) => {
    const alpha = Number(a)
    const beta = Number(b)
    expect(tailError(regularizedBetaLower(alpha, beta, Number(x)), Number(lower))).toBeLessThanOrEqual(
      alpha >= 1e3 && beta >= 1e3 ? 1e-10 : 5e-12,
    )
  })
})

describe('regularizedBetaUpper', () => {
  it.each(fixtures.kernel.incompleteBeta)(
    'preserves the upper tail for shapes %s and %s at %s',
    (a, b, x, _lower, upper) => {
      const alpha = Number(a)
      const beta = Number(b)
      expect(tailError(regularizedBetaUpper(alpha, beta, Number(x)), Number(upper))).toBeLessThanOrEqual(
        alpha >= 1e3 && beta >= 1e3 ? 1e-10 : 5e-12,
      )
    },
  )
})

import { describe, expect, it } from 'bun:test'
import { erfc } from '../../src/internal/special/error-function'
import fixtures from '../fixtures/reference-values.json'
import { tailError } from '../support/accuracy'

describe('erfc', () => {
  it.each(fixtures.kernel.errorFunction)('preserves the complementary tail at %s', (x, expected) => {
    const reference = Number(expected)

    expect(tailError(erfc(Number(x)), reference)).toBeLessThanOrEqual(reference < 1e-100 ? 1e-12 : 1e-14)
  })
})

import { describe, expect, it } from 'bun:test'
import { logGamma } from '../../src/internal/special/log-gamma'
import fixtures from '../fixtures/reference-values.json'

describe('logGamma', () => {
  it.each(fixtures.kernel.logGamma)('matches the 50-digit reference at %s', (x, expected) => {
    const value = Number(expected)

    expect(Math.abs(logGamma(Number(x)) - value)).toBeLessThanOrEqual(3e-16 + 6e-15 * Math.abs(value))
  })
})

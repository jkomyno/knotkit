import { describe, expect, it } from 'bun:test'
import { inverseNormal } from '../../src/internal/special/inverse-normal'
import fixtures from '../fixtures/reference-values.json'

describe('inverseNormal', () => {
  it.each(fixtures.kernel.inverseNormal)('matches the standard-normal quantile at %s', (p, expected) => {
    const reference = Number(expected)

    expect(Math.abs(inverseNormal(Number(p)) - reference)).toBeLessThanOrEqual(1e-14 * Math.abs(reference))
  })
})

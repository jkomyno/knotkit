import { describe, expect, it } from 'bun:test'
import { bellNumber, logBellNumber } from '../../src'
import fixtures from '../fixtures/reference-values.json'
import { assertRelative } from '../support/accuracy'

describe('bellNumber', () => {
  it('counts the partitions of four items', () => {
    expect(bellNumber(4)).toBe(15n)
  })

  it.each(fixtures.rows)('matches the exact reference at $n', ({ n, bell }) => {
    expect(bellNumber(n)).toBe(BigInt(bell))
  })
})

describe('logBellNumber', () => {
  it.each(fixtures.rows)('matches the reference logarithm at $n', ({ n, logBell }) => {
    assertRelative(logBellNumber(n), Number(logBell))
  })
})

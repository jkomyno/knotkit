import { describe, expect, it } from 'bun:test'
import { logStirlingFirstKind, stirlingFirstKind, stirlingFirstKindRow } from '../../src'
import fixtures from '../fixtures/reference-values.json'
import { assertRelative } from '../support/accuracy'

describe('stirlingFirstKind', () => {
  it('counts the permutations of four items with two cycles', () => {
    expect(stirlingFirstKind(4, 2)).toBe(11n)
  })

  it.each(fixtures.rows)('matches exact counts for every cycle count at $n', ({ n, firstKind }) => {
    expect(Array.from({ length: n + 1 }, (_, k) => stirlingFirstKind(n, k))).toEqual(firstKind.map(BigInt))
  })

  it('returns zero for more cycles than items', () => {
    expect(stirlingFirstKind(4, 5)).toBe(0n)
  })
})

describe('stirlingFirstKindRow', () => {
  it.each(fixtures.rows)('matches the complete reference row at $n', ({ n, firstKind }) => {
    expect(stirlingFirstKindRow(n)).toEqual(firstKind.map(BigInt))
  })
})

describe('logStirlingFirstKind', () => {
  it.each(fixtures.rows)('matches the reference logarithms at $n', ({ n, logFirstKind }) => {
    for (let k = 0; k <= n; k += 1) {
      assertRelative(logStirlingFirstKind(n, k), Number(logFirstKind[k]))
    }
  })

  it('returns negative infinity for more cycles than items', () => {
    expect(logStirlingFirstKind(4, 5)).toBe(Number.NEGATIVE_INFINITY)
  })
})

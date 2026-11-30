import { describe, expect, it } from 'bun:test'
import { logStirlingSecondKind, stirlingSecondKind, stirlingSecondKindRow } from '../../src'
import fixtures from '../fixtures/reference-values.json'
import { assertRelative } from '../support/accuracy'

describe('stirlingSecondKind', () => {
  it('counts the partitions of four items into two blocks', () => {
    expect(stirlingSecondKind(4, 2)).toBe(7n)
  })

  it.each(fixtures.rows)('matches exact counts for every block count at $n', ({ n, secondKind }) => {
    expect(Array.from({ length: n + 1 }, (_, k) => stirlingSecondKind(n, k))).toEqual(secondKind.map(BigInt))
  })

  it('returns zero for more blocks than items', () => {
    expect(stirlingSecondKind(4, 5)).toBe(0n)
  })
})

describe('stirlingSecondKindRow', () => {
  it('returns every block count for four items', () => {
    expect(stirlingSecondKindRow(4)).toEqual([0n, 1n, 7n, 6n, 1n])
  })

  it.each(fixtures.rows)('matches the complete reference row at $n', ({ n, secondKind }) => {
    expect(stirlingSecondKindRow(n)).toEqual(secondKind.map(BigInt))
  })
})

describe('logStirlingSecondKind', () => {
  it.each(fixtures.rows)('matches the reference logarithms at $n', ({ n, logSecondKind }) => {
    for (let k = 0; k <= n; k += 1) {
      assertRelative(logStirlingSecondKind(n, k), Number(logSecondKind[k]))
    }
  })

  it('returns negative infinity for more blocks than items', () => {
    expect(logStirlingSecondKind(4, 5)).toBe(Number.NEGATIVE_INFINITY)
  })

  it('remains finite even when the exact count exceeds the double range', () => {
    const { n, k, log } = fixtures.secondKindOverflow

    expect(Number(stirlingSecondKind(n, k))).toBe(Number.POSITIVE_INFINITY)
    assertRelative(logStirlingSecondKind(n, k), Number(log))
  })
})

import { describe, expect, it } from 'bun:test'
import { poolExpectedCounts } from '../../src/internal/pooling'

describe('poolExpectedCounts', () => {
  it('merges low tails inward without changing the order of the categories', () => {
    const categories = [
      { observed: 2, expected: 1 },
      { observed: 3, expected: 4 },
      { observed: 6, expected: 7 },
      { observed: 8, expected: 6 },
      { observed: 1, expected: 2 },
    ]

    expect(poolExpectedCounts(categories, 5)).toEqual([
      { observed: 5, expected: 5 },
      { observed: 6, expected: 7 },
      { observed: 9, expected: 8 },
    ])
  })

  it('merges adjacent low interior counts before absorbing a valid bin', () => {
    const categories = [6, 2, 3, 1, 7].map((expected) => ({ observed: expected, expected }))

    expect(poolExpectedCounts(categories, 5)).toEqual([6, 5, 8].map((expected) => ({ observed: expected, expected })))
  })
})

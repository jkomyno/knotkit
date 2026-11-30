import { describe, expect, it } from 'bun:test'
import { LocalSearchAttempts, inversionTourMutation, sampledBestOfFourLocalSearch, tourCost, tspInstance } from 'src'

describe('sampled best-of-four local search', () => {
  it('accepts a strict improving mutation and reports it once', () => {
    const instance = tspInstance('line', [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ])
    const source = Object.freeze([0, 2, 4, 1, 3])
    const improved = inversionTourMutation(source, 1, 3)
    const result = sampledBestOfFourLocalSearch(instance, source, () => 0, LocalSearchAttempts.make(1))

    expect(tourCost(instance, result.tour)).toBeLessThan(tourCost(instance, source))
    expect(tourCost(instance, result.tour)).toBeLessThanOrEqual(tourCost(instance, improved))
    expect(result.improvements).toBe(1)
  })
})

it.each([-1, 0.5, 2 ** 53])('rejects invalid local-search attempt count %s at construction', (value) => {
  expect(() => LocalSearchAttempts.make(value)).toThrowError(
    expect.objectContaining({ code: 'INVALID_LOCAL_SEARCH_ATTEMPTS' }),
  )
})

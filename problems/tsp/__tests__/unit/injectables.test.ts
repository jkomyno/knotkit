import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import {
  LocalSearchAttempts,
  LOCAL_SEARCH_PRESETS,
  MUTATION_PRESETS,
  PARENT_SELECTION_PRESETS,
  disabledLocalSearch,
  sampledBestOfFourLocalSearch,
  tourCost,
  tspInstance,
} from 'src'

const instance = tspInstance('policies', [
  { x: 0, y: 0 },
  { x: 1, y: 3 },
  { x: 4, y: 4 },
  { x: 7, y: 1 },
  { x: 8, y: 6 },
  { x: 2, y: 8 },
])
const sourceTour = Object.freeze([0, 2, 4, 1, 5, 3])

function expectCanonicalPermutation(tour: readonly number[]): void {
  expect(tour[0]).toBe(0)
  expect(tour.toSorted((left, right) => left - right)).toEqual([0, 1, 2, 3, 4, 5])
}

describe('parent selection presets', () => {
  it.each(Object.entries(PARENT_SELECTION_PRESETS))(
    '%s returns replayable source indices with replacement',
    (_name, factory) => {
      const select = factory(2)
      const left = select(splitmix32(42), [20, 10, 30, 15], 12)
      const right = select(splitmix32(42), [20, 10, 30, 15], 12)

      expect(left).toEqual(right)
      expect(left).toHaveLength(12)
      expect(left.every((index) => index >= 0 && index < 4)).toBe(true)
    },
  )

  it('freezes the shared preset table', () => {
    expect(Object.isFrozen(PARENT_SELECTION_PRESETS)).toBe(true)
  })
})

describe('mutation presets', () => {
  it.each(Object.entries(MUTATION_PRESETS))('%s returns a new frozen canonical permutation', (_name, mutation) => {
    const result = mutation(sourceTour, 1, 4)

    expectCanonicalPermutation(result)
    expect(result).not.toBe(sourceTour)
    expect(Object.isFrozen(result)).toBe(true)
    expect(sourceTour).toEqual([0, 2, 4, 1, 5, 3])
  })

  it('freezes the shared preset table', () => {
    expect(Object.isFrozen(MUTATION_PRESETS)).toBe(true)
  })
})

describe('local-search presets', () => {
  it.each(Object.entries(LOCAL_SEARCH_PRESETS))(
    '%s preserves validity and never worsens cost',
    (_name, localSearch) => {
      const result = localSearch(instance, sourceTour, splitmix32(7), LocalSearchAttempts.make(6))

      expectCanonicalPermutation(result.tour)
      expect(tourCost(instance, result.tour)).toBeLessThanOrEqual(tourCost(instance, sourceTour))
      expect(result.improvements).toBeGreaterThanOrEqual(0)
      expect(result.improvements).toBeLessThanOrEqual(6)
      expect(Object.isFrozen(result)).toBe(true)
      expect(Object.isFrozen(result.tour)).toBe(true)
    },
  )

  it('disabled search consumes no randomness', () => {
    let calls = 0
    const result = disabledLocalSearch(
      instance,
      sourceTour,
      () => {
        calls += 1
        return 0
      },
      LocalSearchAttempts.make(20),
    )

    expect(result).toEqual({ tour: sourceTour, improvements: 0 })
    expect(calls).toBe(0)
  })

  it('sampled best-of-four search uses exactly one sampled pair per attempt', () => {
    let calls = 0
    const attempts = LocalSearchAttempts.make(7)
    const result = sampledBestOfFourLocalSearch(
      instance,
      sourceTour,
      () => {
        calls += 1
        return 0
      },
      attempts,
    )

    expectCanonicalPermutation(result.tour)
    expect(calls).toBe(attempts * 2)
  })

  it('freezes the shared preset table', () => {
    expect(Object.isFrozen(LOCAL_SEARCH_PRESETS)).toBe(true)
  })
})

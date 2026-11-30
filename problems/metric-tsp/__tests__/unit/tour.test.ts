import { describe, expect, it } from 'bun:test'
import { MetricTspInvalidInputError, tourLength } from 'src'
import { buildInstance, LINE, SQUARE } from '../support/instances'
import { walkLength } from '../support/oracles'

describe('tourLength', () => {
  it('sums the closed walk of a tour', () => {
    const instance = buildInstance(SQUARE)

    expect(tourLength(instance, [0, 1, 2, 3])).toBe(40)
    expect(tourLength(instance, [0, 1, 3, 2])).toBe(48)
    expect(tourLength(instance, [3, 2, 1, 0])).toBe(40)
  })

  it('agrees with an independent sum on every rotation of a tour', () => {
    const instance = buildInstance(LINE)
    const tour = [0, 2, 4, 3, 1]

    for (let rotation = 0; rotation < tour.length; rotation += 1) {
      const rotated = [...tour.slice(rotation), ...tour.slice(0, rotation)]

      expect(tourLength(instance, rotated)).toBe(walkLength(instance, tour))
    }
  })

  it('reports zero for the one-vertex tour', () => {
    expect(tourLength(buildInstance([{ x: 5, y: 5 }]), [0])).toBe(0)
  })

  it.each([
    { reason: 'too few positions', tour: [0, 1, 2] },
    { reason: 'a repeated vertex', tour: [0, 1, 2, 1] },
    { reason: 'a vertex outside the instance', tour: [0, 1, 2, 4] },
    { reason: 'a negative vertex', tour: [0, 1, 2, -1] },
    { reason: 'a fractional vertex', tour: [0, 1, 2, 1.5] },
  ])('rejects $reason with INVALID_TOUR', ({ tour }) => {
    expect(() => tourLength(buildInstance(SQUARE), tour)).toThrowError(
      expect.objectContaining({
        moduleName: '@knotkit/problem-metric-tsp',
        _tag: 'InvalidInputError',
        code: 'INVALID_TOUR',
      }),
    )
  })

  it('throws its package-specific invalid-input class', () => {
    expect(() => tourLength(buildInstance(SQUARE), [0])).toThrowError(MetricTspInvalidInputError)
  })
})

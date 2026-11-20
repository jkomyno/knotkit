import { Probability } from '../../src'
import { continuousQuantile, discreteQuantile } from '../../src/internal/quantile-search'

describe('discreteQuantile', () => {
  it.each([
    [
      [0.25, 0.5, 1],
      [1, 1, 2],
    ],
    [
      [0.5, 0.5, 1],
      [0, 0, 2],
    ],
  ] as const)('uses the first rounded cutoff in %j', (cumulative, expected) => {
    const probabilities = [0.5 - 2 ** -54, 0.5, 0.5 + Number.EPSILON / 2]
    expect(probabilities.map((p) => discreteQuantile(Probability.make(p), 0, 2, (x) => cumulative[x], 1))).toEqual(
      expected,
    )
  })
})

describe('continuousQuantile', () => {
  it('finds the first point of a flat region', () => {
    const quantile = continuousQuantile(
      Probability.make(0.5),
      0,
      3,
      (x) => (x < 1 ? 0.5 * x : x <= 2 ? 0.5 : 0.5 + 0.5 * (x - 2)),
      (x) => (x > 1 && x < 2 ? 0 : 0.5),
      1.5,
    )
    expect(quantile).toBe(1)
  })

  it('reaches the first point of a jump using points inside the bracket', () => {
    const evaluations: number[] = []
    const quantile = continuousQuantile(
      Probability.make(0.7),
      0,
      4,
      (x) => {
        evaluations.push(x)
        return x < 1.25 ? 0.5 : 1
      },
      () => 0,
    )
    expect(quantile).toBe(1.25)
    expect(evaluations.length).toBeLessThan(64)
    expect(evaluations.every((x) => x >= 0 && x <= 4)).toBe(true)
  })
})

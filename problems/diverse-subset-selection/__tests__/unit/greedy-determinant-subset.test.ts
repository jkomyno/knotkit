import { describe, expect, it } from 'bun:test'
import { greedyDeterminantSubset } from 'src'

describe('greedyDeterminantSubset', () => {
  it('selects independent directions in preference to exact duplicates', () => {
    const candidates = [
      { features: [2, 0], quality: 4 },
      { features: [-6, 0], quality: 3 },
      { features: [0, 3], quality: 2 },
      { features: [0, 1], quality: 1 },
    ]
    const selection = greedyDeterminantSubset(candidates, 2)

    expect(selection.indices).toEqual([0, 2])
    expect(selection.logDeterminant).toBeCloseTo(Math.log(8), 14)
    expect(candidates.map(({ features }) => features)).toEqual([
      [2, 0],
      [-6, 0],
      [0, 3],
      [0, 1],
    ])
  })

  it('accepts Float32Array features and leaves their coordinates unchanged', () => {
    const features = Float32Array.of(2, 0)
    const candidates = [
      { features, quality: 4 },
      { features: Float64Array.of(0, 3), quality: 2 },
    ]
    const selection = greedyDeterminantSubset(candidates, 2)

    expect(selection.indices).toEqual([0, 1])
    expect(selection.logDeterminant).toBeCloseTo(Math.log(8), 14)
    expect(features).toEqual(Float32Array.of(2, 0))
  })

  it('keeps input order on equal gains and gives the empty set unit determinant', () => {
    const candidates = [
      { features: [0, 1], quality: 1 },
      { features: [1, 0], quality: 1 },
    ]

    expect(greedyDeterminantSubset(candidates, 2)).toEqual({ indices: [0, 1], logDeterminant: 0 })
    expect(greedyDeterminantSubset([], 0)).toEqual({ indices: [], logDeterminant: 0 })
  })

  it('reports insufficient rank when only near-parallel positive-quality vectors remain', () => {
    const candidates = [
      { features: [1, 0], quality: 2 },
      { features: [1, 1e-12], quality: 1 },
      { features: [0, 1], quality: 0 },
    ]

    expect(() => greedyDeterminantSubset(candidates, 2)).toThrow(expect.objectContaining({ code: 'INSUFFICIENT_RANK' }))
  })

  it('rejects false rank from a nearly parallel high-quality pivot', () => {
    const candidates = [
      { features: [1, 1, 0], quality: 1e24 },
      { features: [1, 1, 1e-9], quality: 1e23 },
      { features: [0, 0, 1], quality: 1 },
    ]

    expect(greedyDeterminantSubset(candidates, 2).indices).toEqual([0, 1])
    expect(() => greedyDeterminantSubset(candidates, 3)).toThrow(expect.objectContaining({ code: 'INSUFFICIENT_RANK' }))
  })

  it('compares quality in log space across the finite positive range', () => {
    const candidates = [
      { features: [Number.MAX_VALUE, 0], quality: Number.MAX_VALUE },
      { features: [0, Number.MIN_VALUE], quality: Number.MIN_VALUE },
    ]

    expect(greedyDeterminantSubset(candidates, 2)).toEqual({
      indices: [0, 1],
      logDeterminant: Math.log(Number.MAX_VALUE) + Math.log(Number.MIN_VALUE),
    })
  })

  it('rejects invalid subset sizes and features of different dimensions', () => {
    const candidates = [
      { features: [1], quality: 1 },
      { features: [0, 1], quality: 1 },
    ]

    expect(() => greedyDeterminantSubset(candidates, 3)).toThrow(
      expect.objectContaining({ code: 'INVALID_SUBSET_SIZE' }),
    )
    expect(() => greedyDeterminantSubset(candidates, 1)).toThrow(expect.objectContaining({ code: 'INVALID_CANDIDATE' }))
  })

  it.each([
    { features: [0], quality: 1 },
    { features: [Infinity], quality: 1 },
    { features: [1], quality: -1 },
    { features: [1], quality: NaN },
  ])('rejects an invalid candidate %#', (candidate) => {
    expect(() => greedyDeterminantSubset([candidate], 1)).toThrow(
      expect.objectContaining({ code: 'INVALID_CANDIDATE' }),
    )
  })
})

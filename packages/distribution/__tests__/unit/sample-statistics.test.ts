import { describe, expect, it } from 'bun:test'
import {
  covariance,
  histogram,
  median,
  pearsonCorrelation,
  sampleMean,
  sampleQuantile,
  sampleVariance,
} from '../../src'
import { invalidInput } from '../support/errors'

describe('sampleMean', () => {
  it('averages numbers and typed arrays', () => {
    expect(sampleMean([1, 2, 3, 4])).toBe(2.5)
    expect(sampleMean(new Float64Array([-2, 2, 6]))).toBe(2)
  })

  it('does not overflow when the plain sum would', () => {
    expect(sampleMean([Number.MAX_VALUE, Number.MAX_VALUE])).toBe(Number.MAX_VALUE)
  })

  it('rejects empty and non-finite samples with INVALID_SAMPLE', () => {
    expect(() => sampleMean([])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => sampleMean([1, Number.NaN])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => sampleMean([Infinity])).toThrow(invalidInput('INVALID_SAMPLE'))
  })
})

describe('sampleVariance', () => {
  it('defaults to the unbiased sample variance', () => {
    expect(sampleVariance([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(32 / 7, 12)
  })

  it('computes the population variance with a correction of zero', () => {
    expect(
      sampleVariance([2, 4, 4, 4, 5, 5, 7, 9], {
        degreesOfFreedomCorrection: 0,
      }),
    ).toBe(4)
    expect(sampleVariance([3], { degreesOfFreedomCorrection: 0 })).toBe(0)
  })

  it('stays accurate for a large common offset', () => {
    expect(sampleVariance([1e9 + 4, 1e9 + 7, 1e9 + 13, 1e9 + 16])).toBeCloseTo(30, 6)
  })

  it('rejects an invalid correction with INVALID_PARAMETER', () => {
    for (const degreesOfFreedomCorrection of [-1, 0.5, Number.NaN, Infinity]) {
      expect(() => sampleVariance([1, 2, 3], { degreesOfFreedomCorrection })).toThrow(invalidInput('INVALID_PARAMETER'))
    }
  })

  it('rejects a sample no longer than the correction with INVALID_SAMPLE', () => {
    expect(() => sampleVariance([1])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => sampleVariance([], { degreesOfFreedomCorrection: 0 })).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => sampleVariance([1, 2], { degreesOfFreedomCorrection: 2 })).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => sampleVariance([1, Number.NaN])).toThrow(invalidInput('INVALID_SAMPLE'))
  })
})

describe('median', () => {
  it('returns the middle value or the mean of the middle pair', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([7])).toBe(7)
  })

  it('sorts numerically rather than lexically', () => {
    expect(median([10, 9, 100])).toBe(10)
  })

  it('does not mutate its input', () => {
    const values = [3, 1, 2]
    const typed = new Float64Array([3, 1, 2])

    median(values)
    median(typed)
    expect(values).toEqual([3, 1, 2])
    expect([...typed]).toEqual([3, 1, 2])
  })

  it('interpolates between extreme values without overflowing', () => {
    expect(median([-Number.MAX_VALUE, Number.MAX_VALUE])).toBe(0)
  })

  it('rejects empty and non-finite samples with INVALID_SAMPLE', () => {
    expect(() => median([])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => median([1, -Infinity])).toThrow(invalidInput('INVALID_SAMPLE'))
  })
})

describe('sampleQuantile', () => {
  it('matches NumPy type 7 interpolation', () => {
    const values = [15, 20, 35, 40, 50]

    expect(sampleQuantile(values, 0)).toBe(15)
    expect(sampleQuantile(values, 0.25)).toBe(20)
    expect(sampleQuantile(values, 0.4)).toBe(29)
    expect(sampleQuantile(values, 1)).toBe(50)
    expect(sampleQuantile([1, 2, 3, 4], 0.9)).toBeCloseTo(3.7, 12)
  })

  it('does not mutate its input', () => {
    const values = [5, 1, 3]

    sampleQuantile(values, 0.3)
    expect(values).toEqual([5, 1, 3])
  })

  it('rejects a probability outside [0, 1] with INVALID_PROBABILITY', () => {
    for (const probability of [-0.1, 1.1, Number.NaN, Infinity]) {
      expect(() => sampleQuantile([1, 2], probability)).toThrow(invalidInput('INVALID_PROBABILITY'))
    }
  })

  it('rejects empty and non-finite samples with INVALID_SAMPLE', () => {
    expect(() => sampleQuantile([], 0.5)).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => sampleQuantile([Number.NaN], 0.5)).toThrow(invalidInput('INVALID_SAMPLE'))
  })
})

describe('histogram', () => {
  it('matches np.histogram for equal-width bins', () => {
    expect(histogram([1, 2, 1], { bins: 4 })).toEqual({
      counts: [2, 0, 0, 1],
      edges: [1, 1.25, 1.5, 1.75, 2],
    })
  })

  it('closes the last bin and leaves interior edges half-open', () => {
    expect(histogram([0, 1, 2, 3, 4], { edges: [0, 2, 4] }).counts).toEqual([2, 3])
  })

  it('ignores values outside explicit edges', () => {
    expect(histogram([-1, 0.5, 1.5, 9], { edges: [0, 1, 2] }).counts).toEqual([1, 1])
  })

  it('widens a constant sample by 0.5 on each side', () => {
    expect(histogram([3, 3, 3], { bins: 2 })).toEqual({
      counts: [0, 3],
      edges: [2.5, 3, 3.5],
    })
  })

  it('does not mutate its input', () => {
    const values = [3, 1, 2]
    const edges = [0, 2, 4]

    histogram(values, { edges })
    histogram(values, { bins: 2 })
    expect(values).toEqual([3, 1, 2])
    expect(edges).toEqual([0, 2, 4])
  })

  it('rejects invalid bins and edges with INVALID_PARAMETER', () => {
    for (const bins of [0, -1, 1.5, Number.NaN]) {
      expect(() => histogram([1, 2], { bins })).toThrow(invalidInput('INVALID_PARAMETER'))
    }

    for (const edges of [[1], [], [0, 0], [2, 1], [0, Number.NaN], [0, Infinity]]) {
      expect(() => histogram([1], { edges })).toThrow(invalidInput('INVALID_PARAMETER'))
    }
  })

  it('rejects empty and non-finite samples with INVALID_SAMPLE', () => {
    expect(() => histogram([], { bins: 2 })).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => histogram([Number.NaN], { bins: 2 })).toThrow(invalidInput('INVALID_SAMPLE'))
  })
})

describe('covariance', () => {
  it('computes the unbiased covariance by default', () => {
    expect(covariance([1, 2, 3, 4], [2, 4, 6, 9])).toBeCloseTo(11.5 / 3, 12)
    expect(covariance([1, 2, 3], [1, 2, 3])).toBe(1)
  })

  it('computes the population covariance with a correction of zero', () => {
    expect(covariance([1, 2, 3], [3, 2, 1], { degreesOfFreedomCorrection: 0 })).toBeCloseTo(-2 / 3, 12)
  })

  it('rejects mismatched lengths, non-finite values, and short samples with INVALID_SAMPLE', () => {
    expect(() => covariance([1, 2], [1])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => covariance([1, Number.NaN], [1, 2])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => covariance([1], [1])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => covariance([1, 2], [1, 2], { degreesOfFreedomCorrection: 2 })).toThrow(invalidInput('INVALID_SAMPLE'))
  })

  it('rejects an invalid correction with INVALID_PARAMETER', () => {
    expect(() => covariance([1, 2], [1, 2], { degreesOfFreedomCorrection: -1 })).toThrow(
      invalidInput('INVALID_PARAMETER'),
    )
  })
})

describe('pearsonCorrelation', () => {
  it('returns one for a perfect line and minus one for a decreasing line', () => {
    expect(pearsonCorrelation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12)
    expect(pearsonCorrelation([1, 2, 3], [6, 4, 2])).toBeCloseTo(-1, 12)
  })

  it('matches a reference value', () => {
    expect(pearsonCorrelation([1, 2, 3, 4, 5], [2, 1, 4, 3, 5])).toBeCloseTo(0.8, 12)
  })

  it('stays within [-1, 1] for extreme magnitudes', () => {
    const r = pearsonCorrelation([1e150, 2e150, 3e150], [1e-150, 2e-150, 3.0000001e-150])

    expect(Math.abs(r)).toBeLessThanOrEqual(1)
  })

  it('rejects a constant sample with ZERO_VARIANCE', () => {
    expect(() => pearsonCorrelation([1, 1, 1], [1, 2, 3])).toThrow(invalidInput('ZERO_VARIANCE'))
    expect(() => pearsonCorrelation([1, 2, 3], [5, 5, 5])).toThrow(invalidInput('ZERO_VARIANCE'))
  })

  it('rejects mismatched lengths, short samples, and non-finite values with INVALID_SAMPLE', () => {
    expect(() => pearsonCorrelation([1, 2], [1])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => pearsonCorrelation([1], [1])).toThrow(invalidInput('INVALID_SAMPLE'))
    expect(() => pearsonCorrelation([1, 2], [1, Infinity])).toThrow(invalidInput('INVALID_SAMPLE'))
  })
})

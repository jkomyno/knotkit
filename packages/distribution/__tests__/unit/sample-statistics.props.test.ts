import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  covariance,
  histogram,
  median,
  pearsonCorrelation,
  sampleMean,
  sampleQuantile,
  sampleVariance,
} from '../../src'

const value = fc.double({
  min: -1000,
  max: 1000,
  noNaN: true,
  noDefaultInfinity: true,
})
const sample = fc.array(value, { minLength: 2, maxLength: 40 })
const spreadSample = sample.filter((values) => Math.max(...values) - Math.min(...values) > 1e-3)

describe('sample statistics properties', () => {
  it('keeps variance invariant under shifts and scales it quadratically', () => {
    fc.assert(
      fc.property(
        spreadSample,
        fc.integer({ min: -100, max: 100 }),
        fc.integer({ min: 1, max: 20 }),
        (xs, shift, scale) => {
          const variance = sampleVariance(xs)
          const tolerance = 1e-6 * (1 + variance * scale * scale)

          expect(Math.abs(sampleVariance(xs.map((x) => x + shift)) - variance)).toBeLessThanOrEqual(
            1e-6 * (1 + variance),
          )
          expect(Math.abs(sampleVariance(xs.map((x) => x * scale)) - variance * scale * scale)).toBeLessThanOrEqual(
            tolerance,
          )
        },
      ),
    )
  })

  it('shifts the mean with the data', () => {
    fc.assert(
      fc.property(sample, fc.integer({ min: -100, max: 100 }), (xs, shift) => {
        expect(sampleMean(xs.map((x) => x + shift))).toBeCloseTo(sampleMean(xs) + shift, 8)
      }),
    )
  })

  it('keeps correlation invariant under positive affine maps of either series', () => {
    fc.assert(
      fc.property(
        spreadSample,
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: -100, max: 100 }),
        (xs, scale, shift) => {
          const ys = xs.map((x, index) => x * x + index)

          fc.pre(Math.max(...ys) - Math.min(...ys) > 1e-3)
          const base = pearsonCorrelation(xs, ys)

          expect(
            pearsonCorrelation(
              xs.map((x) => scale * x + shift),
              ys,
            ),
          ).toBeCloseTo(base, 6)
        },
      ),
    )
  })

  it('agrees with the median at probability one half', () => {
    fc.assert(
      fc.property(sample, (xs) => {
        expect(median(xs)).toBe(sampleQuantile(xs, 0.5))
      }),
    )
  })

  it('bounds quantiles by the sample range and orders them by probability', () => {
    fc.assert(
      fc.property(
        sample,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (xs, a, b) => {
          const [low, high] = a <= b ? [a, b] : [b, a]

          expect(sampleQuantile(xs, 0)).toBe(Math.min(...xs))
          expect(sampleQuantile(xs, 1)).toBe(Math.max(...xs))
          expect(sampleQuantile(xs, low)).toBeLessThanOrEqual(sampleQuantile(xs, high))
        },
      ),
    )
  })

  it('equates the covariance of a sample with itself to its variance', () => {
    fc.assert(
      fc.property(sample, fc.constantFrom(0, 1), (xs, degreesOfFreedomCorrection) => {
        expect(covariance(xs, xs, { degreesOfFreedomCorrection })).toBe(
          sampleVariance(xs, { degreesOfFreedomCorrection }),
        )
      }),
    )
  })

  it('correlates a series with an affine image of itself at the sign of the slope', () => {
    fc.assert(
      fc.property(
        spreadSample,
        fc.integer({ min: 1, max: 20 }),
        fc.boolean(),
        fc.integer({ min: -100, max: 100 }),
        (xs, magnitude, negative, offset) => {
          const slope = negative ? -magnitude : magnitude

          expect(
            pearsonCorrelation(
              xs,
              xs.map((x) => slope * x + offset),
            ),
          ).toBeCloseTo(Math.sign(slope), 6)
        },
      ),
    )
  })

  it('keeps correlation within [-1, 1] and symmetric', () => {
    const integers = fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: 2, maxLength: 40 })

    fc.assert(
      fc.property(
        integers.chain((xs) =>
          fc.tuple(
            fc.constant(xs),
            fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: xs.length, maxLength: xs.length }),
          ),
        ),
        ([xs, ys]) => {
          fc.pre(Math.max(...xs) > Math.min(...xs) && Math.max(...ys) > Math.min(...ys))
          const r = pearsonCorrelation(xs, ys)

          expect(r).toBeGreaterThanOrEqual(-1)
          expect(r).toBeLessThanOrEqual(1)
          expect(pearsonCorrelation(ys, xs)).toBeCloseTo(r, 10)
        },
      ),
    )
  })

  it('counts every value exactly once for equal-width bins', () => {
    fc.assert(
      fc.property(sample, fc.integer({ min: 1, max: 30 }), (xs, bins) => {
        const { counts, edges } = histogram(xs, { bins })

        expect(counts).toHaveLength(bins)
        expect(edges).toHaveLength(bins + 1)
        expect(counts.reduce((total, count) => total + count, 0)).toBe(xs.length)
      }),
    )
  })

  it('counts exactly the values inside explicit edges', () => {
    fc.assert(
      fc.property(sample, (xs) => {
        const edges = [-500, -100, 0, 250, 500]
        const { counts } = histogram(xs, { edges })
        const inside = xs.filter((x) => x >= -500 && x <= 500).length

        expect(counts.reduce((total, count) => total + count, 0)).toBe(inside)
      }),
    )
  })

  it('leaves input arrays untouched', () => {
    fc.assert(
      fc.property(spreadSample, (xs) => {
        const snapshot = [...xs]
        const typed = Float64Array.from(xs)

        median(xs)
        sampleQuantile(xs, 0.3)
        histogram(xs, { bins: 3 })
        sampleVariance(xs)
        covariance(xs, xs)
        pearsonCorrelation(xs, xs)
        median(typed)
        expect(xs).toEqual(snapshot)
        expect([...typed]).toEqual(snapshot)
      }),
    )
  })
})

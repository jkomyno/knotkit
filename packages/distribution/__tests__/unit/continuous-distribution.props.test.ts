import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { betaDistribution } from '../../src/beta-distribution'
import { chiSquaredDistribution } from '../../src/chi-squared-distribution'
import { exponentialDistribution } from '../../src/exponential-distribution'
import { fDistribution } from '../../src/f-distribution'
import { gammaDistribution } from '../../src/gamma-distribution'
import { logNormalDistribution } from '../../src/log-normal-distribution'
import { normalDistribution } from '../../src/normal-distribution'
import { Probability } from '../../src/probability'
import { studentTDistribution } from '../../src/student-t-distribution'
import { uniformDistribution } from '../../src/uniform-distribution'
import { invalidInput } from '../support/errors'

const cases = [
  ['normal', (offset: number, scale: number) => normalDistribution({ mean: offset, standardDeviation: scale })],
  [
    'log normal',
    (offset: number, scale: number) => logNormalDistribution({ logMean: offset, logStandardDeviation: scale / 4 }),
  ],
  ['gamma', (offset: number, scale: number) => gammaDistribution({ shape: Math.abs(offset) + 0.25, rate: scale })],
  ['exponential', (_offset: number, scale: number) => exponentialDistribution({ rate: scale })],
  [
    'chi-squared',
    (offset: number, scale: number) => chiSquaredDistribution({ degreesOfFreedom: Math.abs(offset) + scale }),
  ],
  ['beta', (offset: number, scale: number) => betaDistribution({ alpha: Math.abs(offset) + 0.25, beta: scale })],
  [
    'student-t',
    (offset: number, scale: number) => studentTDistribution({ degreesOfFreedom: Math.abs(offset) + scale + 4 }),
  ],
  [
    'f',
    (offset: number, scale: number) =>
      fDistribution({ numeratorDegreesOfFreedom: scale, denominatorDegreesOfFreedom: Math.abs(offset) + 4.5 }),
  ],
  [
    'uniform',
    (offset: number, scale: number) => uniformDistribution({ lowerBound: offset, upperBound: offset + scale }),
  ],
] as const

describe('continuous distributions', () => {
  const numericString = '2' as unknown as number

  it.each([
    ['standardDeviation', () => normalDistribution({ mean: 0, standardDeviation: numericString })],
    ['logStandardDeviation', () => logNormalDistribution({ logMean: 0, logStandardDeviation: numericString })],
    ['shape', () => gammaDistribution({ shape: numericString, rate: 1 })],
    ['rate', () => exponentialDistribution({ rate: numericString })],
    ['degreesOfFreedom', () => chiSquaredDistribution({ degreesOfFreedom: numericString })],
    ['alpha', () => betaDistribution({ alpha: numericString, beta: 3 })],
    ['beta', () => betaDistribution({ alpha: 3, beta: numericString })],
    ['degreesOfFreedom', () => studentTDistribution({ degreesOfFreedom: numericString })],
    [
      'numeratorDegreesOfFreedom',
      () => fDistribution({ numeratorDegreesOfFreedom: numericString, denominatorDegreesOfFreedom: 3 }),
    ],
    [
      'denominatorDegreesOfFreedom',
      () => fDistribution({ numeratorDegreesOfFreedom: 3, denominatorDegreesOfFreedom: numericString }),
    ],
  ] as const)('rejects a numeric string for %s', (field, create) => {
    expect(create).toThrowError(invalidInput('INVALID_PARAMETER'))
    expect(create).toThrowError(field)
  })

  it.each(cases)('keeps the probability residual and first moments consistent for %s', (_name, create) => {
    fc.assert(
      fc.property(
        fc.double({ min: -2, max: 2, noNaN: true }),
        fc.double({ min: 0.25, max: 4, noNaN: true }),
        fc.double({ min: 0.001, max: 0.999, noNaN: true }),
        (offset, scale, value) => {
          const distribution = create(offset, scale)
          const p = Probability.make(value)
          const quantile = distribution.quantile(p)
          const error = Math.abs(distribution.cumulativeProbability(quantile) - p)
          const tolerance = 1e-12 * Math.max(p, distribution.density(quantile) * Math.abs(quantile))
          const second = distribution.rawMoment(2)
          const expectedSecond = distribution.variance + distribution.mean ** 2

          expect(quantile).toBeGreaterThanOrEqual(distribution.support.lowerBound)
          expect(quantile).toBeLessThanOrEqual(distribution.support.upperBound)
          expect(error).toBeLessThanOrEqual(tolerance)
          expect(distribution.rawMoment(0)).toBe(1)
          expect(distribution.rawMoment(1)).toBe(distribution.mean)
          expect(Math.abs(second - expectedSecond)).toBeLessThanOrEqual(1e-12 * expectedSecond)
        },
      ),
      { seed: 20261119 },
    )
  })
})

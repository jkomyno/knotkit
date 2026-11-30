import { describe, expect, it } from 'bun:test'
import {
  deviancePart,
  logBinomialMass,
  logHypergeometricMass,
  logPoissonMass,
  stirlingError,
} from '../../src/internal/special/loader'
import fixtures from '../fixtures/reference-values.json'

import { scaledLogMassError } from '../support/accuracy'

describe('stirlingError', () => {
  it.each(fixtures.kernel.loader.stirlingError)('matches the log-Gamma remainder at %s', (x, expected) => {
    const reference = Number(expected)

    expect(Math.abs(stirlingError(Number(x)) - reference)).toBeLessThanOrEqual(1e-13 * Math.abs(reference))
  })
})

describe('deviancePart', () => {
  it.each(fixtures.kernel.loader.deviancePart)('preserves the deviance at %s around %s', (x, mean, expected) => {
    const reference = Number(expected)

    expect(Math.abs(deviancePart(Number(x), Number(mean)) - reference)).toBeLessThanOrEqual(1e-13 * Math.abs(reference))
  })
})

describe('logPoissonMass', () => {
  it.each(fixtures.kernel.loader.logPoissonMass)('matches the mass at %s for mean %s', (k, mean, expected) => {
    expect(scaledLogMassError(logPoissonMass(Number(k), Number(mean)), Number(expected))).toBeLessThanOrEqual(1)
  })
})

describe('logBinomialMass', () => {
  it.each(fixtures.kernel.loader.logBinomialMass)(
    'matches the mass at %s for %s trials with success probability %s',
    (k, trials, probability, expected) => {
      expect(
        scaledLogMassError(logBinomialMass(Number(k), Number(trials), Number(probability)), Number(expected)),
      ).toBeLessThanOrEqual(1)
    },
  )
})

describe('logHypergeometricMass', () => {
  it.each(fixtures.kernel.loader.logHypergeometricMass)(
    'matches the exact count at %s for population %s, success count %s and sample size %s',
    (k, population, successes, sample, expected) => {
      expect(
        scaledLogMassError(
          logHypergeometricMass(Number(k), Number(population), Number(successes), Number(sample)),
          Number(expected),
        ),
      ).toBeLessThanOrEqual(1)
    },
  )
})

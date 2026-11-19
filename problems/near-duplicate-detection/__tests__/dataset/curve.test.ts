import { binomialDistribution, Probability } from '@knotkit/distribution'
import { binomialTest } from '@knotkit/hypothesis-test'
import { expect, test } from 'vitest'
import { bandCandidates } from 'src/bands'
import { signDocuments } from 'src/signatures'
import { scorePair } from 'src/verify'
import { BAND_SETTINGS, candidateProbability, PINNED_OPTIONS, prepareEvaluation } from '../support/curve'
import { loadFixtures } from '../support/fixtures'

test.each(BAND_SETTINGS)('the curve has exact endpoints for $bandCount × $rowsPerBand', (setting) => {
  expect(candidateProbability(0, setting)).toBe(0)
  expect(candidateProbability(1, setting)).toBe(1)
})

test('set-level pairs at Jaccard 1/2 agree with the independent-band model at alpha 0.01', () => {
  const setting = { bandCount: 16, rowsPerBand: 4 }
  const trials = 512
  // Each set has 12 IDs, shares 8 with its mate, and shares none with any other pair.
  const rows = Array.from({ length: trials * 2 }, (_, document) => {
    const start = (document >>> 1) * 16 + (document % 2) * 4
    return Uint32Array.from({ length: 12 }, (_element, offset) => start + offset)
  })
  const signatures = signDocuments(rows, { signatureSize: 64, seed: PINNED_OPTIONS.seed })
  let successes = 0
  bandCandidates(
    signatures,
    setting,
  )((left, right) => {
    expect(left >>> 1).toBe(right >>> 1)
    successes += 1
  })
  const bands = binomialDistribution({
    trials: setting.bandCount,
    successProbability: Probability.make(0.5 ** setting.rowsPerBand),
  })
  const result = binomialTest(successes, trials, { successProbability: bands.survivalProbability(0) })
  expect(result.pValue).toBeGreaterThanOrEqual(0.01)
})

test('planted-pair candidacy is within four standard deviations of the Poisson-binomial mean', () => {
  const corpus = loadFixtures()[0].load()
  const { windowIds, signatures } = prepareEvaluation(corpus.documents)
  const setting = { bandCount: 16, rowsPerBand: 4 }
  const mates = new Map(corpus.plantedPairs)
  let expected = 0
  let variance = 0
  for (const [left, right] of corpus.plantedPairs) {
    const { intersection, union } = scorePair(windowIds[left], windowIds[right])
    const probability = candidateProbability(intersection / union, setting)
    expected += probability
    variance += probability * (1 - probability)
  }
  let observed = 0
  bandCandidates(
    signatures,
    setting,
  )((left, right) => {
    if (mates.get(left) === right) {
      observed += 1
    }
  })
  expect(Math.abs(observed - expected)).toBeLessThanOrEqual(4 * Math.sqrt(variance))
})

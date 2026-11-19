import { factorial, stirlingFirstKindRow } from '@knotkit/combinatorics'
import { Probability, probabilityTableDistribution } from '@knotkit/distribution'
import { chiSquaredGoodnessOfFitTest } from '@knotkit/hypothesis-test'
import { splitmix32 } from '@knotkit/prng'
import { shuffled } from 'src'
import { assert } from 'vitest'
import { sattolo, swapWithAnyIndex } from './helpers/controls'
import { ACCEPT_P_VALUE, REJECT_P_VALUE, STUDY_SEED, countsOf, fitEvidence } from './helpers/fit'

function countCycles(permutation: readonly number[]): number {
  const visited = new Uint8Array(permutation.length)
  let cycles = 0
  for (let first = 0; first < permutation.length; first += 1) {
    if (visited[first] !== 0) {
      continue
    }
    cycles += 1
    for (let index = first; visited[index] === 0; index = permutation[index]) {
      visited[index] = 1
    }
  }
  return cycles
}

function permutationRank(permutation: readonly number[]): number {
  let rank = 0
  for (let first = 0; first < permutation.length; first += 1) {
    let smaller = 0
    for (let second = first + 1; second < permutation.length; second += 1) {
      if (permutation[second] < permutation[first]) {
        smaller += 1
      }
    }
    rank = rank * (permutation.length - first) + smaller
  }
  return rank
}

describe('shuffled', () => {
  // The unit suite enumerates three-element scripts. These studies exercise larger permutations
  // with a real generator and measure two different failure modes.
  it('fits the ten-element cycle-count law and rejects Sattolo (AE8)', () => {
    const size = 10
    const permutations = Number(factorial(size))
    const law = probabilityTableDistribution({
      values: Array.from({ length: size }, (_, index) => index + 1),
      probabilities: stirlingFirstKindRow(size)
        .slice(1)
        .map((count) => Probability.make(Number(count) / permutations)),
    })
    const values = Array.from({ length: size }, (_, index) => index)
    // One cycle has null probability 1/10. Sattolo forces it on every trial.
    const trials = 256
    const random = splitmix32(STUDY_SEED)
    const control = splitmix32(STUDY_SEED)
    const observed = countsOf(trials, size, () => countCycles(shuffled(random, values)) - 1)
    const biased = countsOf(trials, size, () => countCycles(sattolo(control, values)) - 1)
    const options = { minimumExpectedCount: 5 }
    const fit = chiSquaredGoodnessOfFitTest(observed, law.parameters.probabilities, options)
    const bad = chiSquaredGoodnessOfFitTest(biased, law.parameters.probabilities, options)

    expect(fit.minimumExpectedCount).toBeGreaterThanOrEqual(5)
    expect(fit.degreesOfFreedom).toBeLessThan(size - 1)
    expect(biased[0]).toBe(trials)
    assert.isAbove(fit.pValue, ACCEPT_P_VALUE, fitEvidence('Fisher–Yates cycle count', fit))
    assert.isBelow(bad.pValue, REJECT_P_VALUE, fitEvidence('Sattolo cycle count', bad))
  })

  it('fits all five-element permutations and rejects swapping with any index', () => {
    const values = [0, 1, 2, 3, 4]
    const permutations = Number(factorial(values.length))
    const probabilities = Array<Probability>(permutations).fill(Probability.make(1 / permutations))
    // The first entry is 1 in 756 of the 3,125 equiprobable control scripts. Under the null it has probability 1/5.
    const trials = 100_000
    const random = splitmix32(STUDY_SEED)
    const control = splitmix32(STUDY_SEED)
    const observed = countsOf(trials, permutations, () => permutationRank(shuffled(random, values)))
    const biased = countsOf(trials, permutations, () => permutationRank(swapWithAnyIndex(control, values)))
    const fit = chiSquaredGoodnessOfFitTest(observed, probabilities)
    const bad = chiSquaredGoodnessOfFitTest(biased, probabilities)

    assert.isAbove(fit.pValue, ACCEPT_P_VALUE, fitEvidence('Fisher–Yates permutations', fit))
    assert.isBelow(bad.pValue, REJECT_P_VALUE, fitEvidence('swap with any index permutations', bad))
  })
})

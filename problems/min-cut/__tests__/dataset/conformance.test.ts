import { splitmix32 } from '@knotkit/prng'
import { TrialCount, kargerStein } from 'src'
import { loadFixtures } from '../support/fixtures'

/** Fixed per-graph budget: conformance is reproducible and never runs until a timeout. */
const CONFORMANCE_TRIALS = TrialCount.make(1)
const CONFORMANCE_SEED = 0

describe('seeded Karger-Stein conformance', () => {
  it.each(loadFixtures())('matches the recorded cut of $name', (fixture) => {
    const result = kargerStein(fixture.load(), {
      trials: CONFORMANCE_TRIALS,
      random: splitmix32(CONFORMANCE_SEED ^ fixture.index),
    })

    expect(result.cutSize).toBe(fixture.expectedCut)
    expect(result.trials).toBe(CONFORMANCE_TRIALS)
  })
})

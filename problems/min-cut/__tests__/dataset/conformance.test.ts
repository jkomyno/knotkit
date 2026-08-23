import { splitmix32 } from '@knotkit/prng'
import { kargerStein } from 'src'
import { FIXTURE_CASES, readExpectedCut, readFixtureGraph } from '../support/fixtures'

/** Fixed per-graph budget: conformance is reproducible and never runs until a timeout. */
const CONFORMANCE_TRIALS = 1
const CONFORMANCE_SEED = 0

describe('seeded Karger-Stein conformance', () => {
  it.each(FIXTURE_CASES)('matches $outputName from $inputName', (fixture) => {
    const graph = readFixtureGraph(fixture)
    const result = kargerStein(graph, {
      trials: CONFORMANCE_TRIALS,
      random: splitmix32(CONFORMANCE_SEED ^ fixture.id),
    })

    expect(result.cutSize).toBe(readExpectedCut(fixture))
    expect(result.trials).toBe(CONFORMANCE_TRIALS)
  })
})

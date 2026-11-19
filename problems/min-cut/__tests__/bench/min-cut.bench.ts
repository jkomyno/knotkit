import { splitmix32 } from '@knotkit/prng'
import { describe, test } from 'vitest'
import { TrialCount, DISJOINT_SET_PRESETS, karger, kargerStein } from 'src'
import { loadFixtures } from '../support/fixtures'

const BENCH_FIXTURE_INDEX = 20
const SEED = 20
const TRIALS = TrialCount.make(1)
const fixture = loadFixtures().find((candidate) => candidate.index === BENCH_FIXTURE_INDEX)

if (fixture === undefined) {
  throw new Error(`No vendored fixture has upstream index ${BENCH_FIXTURE_INDEX}`)
}

const graph = fixture.load()
const benchmarkSink = new Float64Array(1)

/** Fixed counts keep the recursive run bounded and both algorithm rows equally sampled. */
const ALGORITHM_OPTIONS = {
  iterations: 5,
  time: 0,
  warmupIterations: 1,
  warmupTime: 0,
} as const

/** More samples for the much shorter classic contraction layout comparison. */
const LAYOUT_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

const graphLabel = `${fixture.name} (n = ${graph.vertexCount}, m = ${graph.edgeCount})`

describe(`Per-run algorithm cost, not equal-confidence performance: ${graphLabel}`, () => {
  test('classic Karger and Karger-Stein', async ({ bench }) => {
    await bench.compare(
      bench('classic Karger / one full contraction', () => {
        benchmarkSink[0] = karger(graph, { trials: TRIALS, random: splitmix32(SEED) }).cutSize
      }),
      bench('Karger-Stein / one recursive run', () => {
        benchmarkSink[0] = kargerStein(graph, { trials: TRIALS, random: splitmix32(SEED) }).cutSize
      }),
      ALGORITHM_OPTIONS,
    )
  })
})

describe(`Classic contraction by disjoint-set layout: ${graphLabel}`, () => {
  test('all disjoint-set presets', async ({ bench }) => {
    const layouts = Object.entries(DISJOINT_SET_PRESETS).map(([layout, disjointSet]) =>
      bench(`classic Karger / ${layout}`, () => {
        benchmarkSink[0] = karger(graph, { trials: TRIALS, random: splitmix32(SEED), disjointSet }).cutSize
      }),
    )

    await bench.compare(...layouts, LAYOUT_OPTIONS)
  })
})

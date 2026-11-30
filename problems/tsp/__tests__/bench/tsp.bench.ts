import { benchmarkTest } from 'knotkit/testing'
import { splitmix32 } from 'knotkit/prng'
import { describe, test } from 'bun:test'
import { LocalSearchAttempts, MUTATION_PRESETS, PARENT_SELECTION_PRESETS, disabledLocalSearch, tspEvolution } from 'src'
import type { TspEvolutionOptions, TspInstance } from 'src'
import { loadTspFixtures } from '../support/fixtures'

const benchmark = benchmarkTest(test)

const attempts = LocalSearchAttempts.make(4)
const noAttempts = LocalSearchAttempts.make(0)
const SEED = 0x5eed
const POPULATION_SIZE = 20
const OFFSPRING_SIZE = 40
const GENERATION_BUDGET = 20
const STAGNATION_BUDGET = 10
const benchmarkSink = new Float64Array(1)
const fixtures = loadTspFixtures()

function fixture(dimension: number): TspInstance {
  const match = fixtures.find((candidate) => candidate.dimension === dimension)

  if (match === undefined) {
    throw new Error(`Missing ${dimension}-city benchmark fixture`)
  }

  return match.load()
}

const small = fixture(10)
const medium = fixture(50)

function baseOptions(): TspEvolutionOptions {
  return {
    random: splitmix32(SEED),
    populationSize: POPULATION_SIZE,
    offspringSize: OFFSPRING_SIZE,
    tournamentSize: 4,
    crossoverRate: 0.8,
    mutationRate: 0.4,
    maxGenerations: GENERATION_BUDGET,
    maxGenerationsWithoutImprovement: STAGNATION_BUDGET,
    localSearchInterval: 5,
    localSearchAttempts: attempts,
  }
}

function recordRun(instance: TspInstance, options: TspEvolutionOptions): void {
  benchmarkSink[0] = tspEvolution(instance, options).run().bestCost
}

const OPERATOR_OPTIONS = {
  iterations: 20,
  time: 0,
  warmupIterations: 3,
  warmupTime: 0,
} as const

const COMPLETE_RUN_OPTIONS = {
  iterations: 5,
  time: 0,
  warmupIterations: 1,
  warmupTime: 0,
} as const

describe('One-generation policy cost on sim-grid-B-050, including population construction', () => {
  benchmark('all parent-selection and mutation presets', async ({ bench }) => {
    const parentSelectionBenchmarks = Object.entries(PARENT_SELECTION_PRESETS).map(([preset, parentSelection]) =>
      bench(`parent selection / ${preset}`, () => {
        recordRun(medium, {
          ...baseOptions(),
          maxGenerations: 1,
          maxGenerationsWithoutImprovement: 1,
          localSearchInterval: undefined,
          localSearchAttempts: noAttempts,
          localSearch: disabledLocalSearch,
          parentSelection,
        })
      }),
    )
    const mutationBenchmarks = Object.entries(MUTATION_PRESETS).map(([preset, mutation]) =>
      bench(`mutation / ${preset}`, () => {
        recordRun(medium, {
          ...baseOptions(),
          maxGenerations: 1,
          maxGenerationsWithoutImprovement: 1,
          localSearchInterval: undefined,
          localSearchAttempts: noAttempts,
          localSearch: disabledLocalSearch,
          mutation,
        })
      }),
    )

    await bench.compare(...parentSelectionBenchmarks, ...mutationBenchmarks, OPERATOR_OPTIONS)
  })
})

describe('Bounded complete runs with identical policy budgets', () => {
  benchmark('10-city and 50-city fixtures', async ({ bench }) => {
    const fixtureBenchmarks = [small, medium].map((instance) =>
      bench(`${instance.name} / at most ${GENERATION_BUDGET} generations`, () => {
        recordRun(instance, baseOptions())
      }),
    )

    await bench.compare(...fixtureBenchmarks, COMPLETE_RUN_OPTIONS)
  })
})

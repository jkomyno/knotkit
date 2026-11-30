import { describe, expect, it } from 'bun:test'
import { splitmix32 } from 'knotkit/prng'
import { LocalSearchAttempts, disabledLocalSearch, tspEvolution } from 'src'
import type { TspGeneration } from 'src'
import { loadTspFixtures } from '../support/fixtures'
import { heldKarpOptimalCost, oracleTourCost } from '../support/oracles'

const fixtures = loadTspFixtures()

function fixtureWithDimension(dimension: number) {
  const fixture = fixtures.find((candidate) => candidate.dimension === dimension)

  if (fixture === undefined) {
    throw new Error(`Missing ${dimension}-city fixture`)
  }

  return fixture
}

describe('small exact optima', () => {
  it.each([
    [10, 3_533],
    [15, 4_235],
  ])('independently confirms the %i-city optimum as %i', (dimension, expected) => {
    expect(heldKarpOptimalCost(fixtureWithDimension(dimension).load())).toBe(expected)
  })

  it('reaches the independently confirmed 10-city optimum with a fixed seed and budget', () => {
    const instance = fixtureWithDimension(10).load()
    const final = tspEvolution(instance, {
      random: splitmix32(0),
      populationSize: 20,
      offspringSize: 40,
      tournamentSize: 4,
      crossoverRate: 0.8,
      mutationRate: 0.4,
      maxGenerations: 200,
      maxGenerationsWithoutImprovement: 50,
      localSearchInterval: 5,
      localSearchAttempts: LocalSearchAttempts.make(8),
    }).run()

    expect(heldKarpOptimalCost(instance)).toBe(3_533)
    expect(final.bestCost).toBe(3_533)
  })
})

describe('bounded fixture conformance', () => {
  it.each(fixtures)('replays $fileName deterministically with valid finite metrics', (fixture) => {
    const instance = fixture.load()

    function run(): readonly TspGeneration[] {
      const solver = tspEvolution(instance, {
        random: splitmix32(0x5eed ^ fixture.dimension),
        populationSize: 6,
        offspringSize: 8,
        tournamentSize: 2,
        crossoverRate: 0.75,
        mutationRate: 0.35,
        maxGenerations: 3,
        maxGenerationsWithoutImprovement: 3,
        localSearchInterval: undefined,
        localSearchAttempts: LocalSearchAttempts.make(0),
        localSearch: disabledLocalSearch,
      })
      const generations = [solver.snapshot()]

      while (!solver.isComplete()) {
        generations.push(solver.step())
      }

      return generations
    }

    const left = run()
    const right = run()

    expect(left).toEqual(right)
    let previousBestCost = Number.POSITIVE_INFINITY

    for (const generation of left) {
      expect(generation.bestTour[0]).toBe(0)
      expect(new Set(generation.bestTour).size).toBe(instance.points.length)
      expect(generation.bestTour.every((city) => city >= 0 && city < instance.points.length)).toBe(true)
      expect(generation.bestCost).toBe(oracleTourCost(instance, generation.bestTour))
      expect(Number.isFinite(generation.meanCost)).toBe(true)
      expect(Number.isFinite(generation.worstCost)).toBe(true)
      expect(generation.bestCost).toBeLessThanOrEqual(generation.generationBestCost)
      expect(generation.bestCost).toBeLessThanOrEqual(previousBestCost)
      previousBestCost = generation.bestCost
    }
  })
})

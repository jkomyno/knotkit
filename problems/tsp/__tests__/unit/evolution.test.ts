import fc from 'fast-check'
import { test } from 'vitest'
import { splitmix32 } from '@knotkit/prng'
import {
  LocalSearchAttempts,
  type LocalSearch,
  type ParentSelectionFactory,
  type TourMutation,
  TspInvalidInputError,
  disabledLocalSearch,
  tourCost,
  tspEvolution,
  tspInstance,
} from 'src'
import type { TspEvolutionOptions, TspGeneration, TspInstance } from 'src'

const baseInstance = tspInstance('evolution', [
  { x: 0, y: 0 },
  { x: 1, y: 4 },
  { x: 4, y: 6 },
  { x: 8, y: 5 },
  { x: 9, y: 1 },
  { x: 4, y: 2 },
])

const sequentialParents: ParentSelectionFactory = () => (_random, costs, selectionSize) =>
  Array.from({ length: selectionSize }, (_unused, index) => index % costs.length)

function options(random: () => number, overrides: Partial<TspEvolutionOptions> = {}): TspEvolutionOptions {
  return {
    random,
    populationSize: 4,
    offspringSize: 4,
    tournamentSize: 2,
    crossoverRate: 0.75,
    mutationRate: 0.4,
    maxGenerations: 5,
    maxGenerationsWithoutImprovement: 5,
    localSearchInterval: 2,
    localSearchAttempts: LocalSearchAttempts.make(2),
    ...overrides,
  }
}

function expectGeneration(instance: TspInstance, generation: TspGeneration): void {
  expect(generation.kind).toBe('tsp-generation')
  expect(generation.bestTour[0]).toBe(0)
  expect(generation.bestTour.toSorted((left, right) => left - right)).toEqual(
    Array.from({ length: instance.points.length }, (_unused, index) => index),
  )
  expect(generation.bestCost).toBe(tourCost(instance, generation.bestTour))
  expect(Number.isFinite(generation.generationBestCost)).toBe(true)
  expect(Number.isFinite(generation.meanCost)).toBe(true)
  expect(Number.isFinite(generation.worstCost)).toBe(true)
  expect(generation.generationBestCost).toBeLessThanOrEqual(generation.worstCost)
  expect(generation.meanCost).toBeGreaterThanOrEqual(generation.generationBestCost)
  expect(generation.meanCost).toBeLessThanOrEqual(generation.worstCost)
  expect(Object.isFrozen(generation)).toBe(true)
  expect(Object.isFrozen(generation.bestTour)).toBe(true)
}

function countedLocalSearch(): readonly [LocalSearch, () => readonly number[]] {
  const attemptsSeen: number[] = []
  let calls = 0
  const localSearch: LocalSearch = (_instance, tour, _random, attempts) => {
    calls += 1
    attemptsSeen.push(attempts)
    return { tour, improvements: 0 }
  }
  return [localSearch, () => [calls, ...attemptsSeen]]
}

describe('tspEvolution', () => {
  it('starts from a frozen generation-zero record with zero operator counters', () => {
    const solver = tspEvolution(baseInstance, options(splitmix32(1)))
    const initial = solver.snapshot()

    expect(solver.kind).toBe('tsp-evolution')
    expect(Object.isFrozen(solver)).toBe(true)
    expect(initial).toMatchObject({
      generation: 0,
      generationsWithoutImprovement: 0,
      crossovers: 0,
      mutations: 0,
      localSearchImprovements: 0,
    })
    expectGeneration(baseInstance, initial)
    expect(JSON.parse(JSON.stringify(initial))).toEqual(initial)
  })

  it('uses raw crossover and per-offspring mutation decisions from an exact draw script', () => {
    const draws = [0, 0, 0.25, 0, 0, 0.25, 0, 0, 0.75, 0, 0]
    let drawIndex = 0
    const mutationPairs: Array<readonly [number, number]> = []
    const mutation: TourMutation = (tour, first, second) => {
      expect(Object.isFrozen(tour)).toBe(true)
      mutationPairs.push([first, second])
      return [...tour]
    }
    const solver = tspEvolution(
      tspInstance('scripted', [
        { x: 0, y: 0 },
        { x: 2, y: 1 },
        { x: 4, y: 0 },
        { x: 2, y: 5 },
      ]),
      options(
        () => {
          const draw = draws[drawIndex]
          drawIndex += 1

          if (draw === undefined) {
            throw new Error('The solver consumed more randomness than the script provides')
          }

          return draw
        },
        {
          populationSize: 2,
          offspringSize: 2,
          tournamentSize: 1,
          crossoverRate: 0.5,
          mutationRate: 0.5,
          maxGenerations: 1,
          maxGenerationsWithoutImprovement: 2,
          localSearchInterval: undefined,
          localSearchAttempts: LocalSearchAttempts.make(0),
          parentSelection: sequentialParents,
          mutation,
        },
      ),
    )

    const generation = solver.step()

    expect(generation.crossovers).toBe(1)
    expect(generation.mutations).toBe(1)
    expect(mutationPairs).toEqual([[1, 3]])
    expect(drawIndex).toBe(draws.length)
  })

  it('retains one prior elite by replacing the first worst survivor', () => {
    const instance = tspInstance('elite-line', [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ])
    const badTour = Object.freeze([0, 2, 4, 1, 3])
    const observedCosts: number[][] = []
    const parents: ParentSelectionFactory = () => (_random, costs, selectionSize) => {
      observedCosts.push([...costs])
      return Array.from({ length: selectionSize }, () => 0)
    }
    const solver = tspEvolution(
      instance,
      options(() => 0, {
        populationSize: 2,
        offspringSize: 2,
        tournamentSize: 1,
        crossoverRate: 0,
        mutationRate: 1,
        maxGenerations: 2,
        maxGenerationsWithoutImprovement: 3,
        localSearchInterval: undefined,
        localSearchAttempts: LocalSearchAttempts.make(0),
        parentSelection: parents,
        mutation: () => badTour,
      }),
    )
    const eliteCost = solver.snapshot().bestCost
    const badCost = tourCost(instance, badTour)

    expect(badCost).toBeGreaterThan(eliteCost)
    solver.step()
    solver.step()

    expect(observedCosts[1]).toEqual([eliteCost, badCost])
    expect(observedCosts[1].filter((cost) => cost === eliteCost)).toHaveLength(1)
  })

  it('runs local search on interval one, a regular interval, and never when disabled by cadence', () => {
    const [everyGeneration, everyCounts] = countedLocalSearch()
    const everySolver = tspEvolution(
      baseInstance,
      options(splitmix32(2), {
        crossoverRate: 0,
        mutationRate: 0,
        localSearchInterval: 1,
        localSearchAttempts: LocalSearchAttempts.make(3),
        parentSelection: sequentialParents,
        localSearch: everyGeneration,
      }),
    )
    everySolver.step()
    expect(everyCounts()).toEqual([4, 3, 3, 3, 3])

    const [regular, regularCounts] = countedLocalSearch()
    const regularSolver = tspEvolution(
      baseInstance,
      options(splitmix32(3), {
        crossoverRate: 0,
        mutationRate: 0,
        localSearchInterval: 2,
        localSearchAttempts: LocalSearchAttempts.make(2),
        parentSelection: sequentialParents,
        localSearch: regular,
      }),
    )
    regularSolver.step()
    expect(regularCounts()).toEqual([0])
    regularSolver.step()
    expect(regularCounts()).toEqual([4, 2, 2, 2, 2])

    let disabledCalls = 0
    const disabled: LocalSearch = (instance, tour, random, attempts) => {
      disabledCalls += 1
      return disabledLocalSearch(instance, tour, random, attempts)
    }
    const disabledSolver = tspEvolution(
      baseInstance,
      options(splitmix32(4), {
        crossoverRate: 0,
        mutationRate: 0,
        localSearchInterval: undefined,
        parentSelection: sequentialParents,
        localSearch: disabled,
      }),
    )
    disabledSolver.step()
    disabledSolver.step()
    expect(disabledCalls).toBe(0)
  })

  it('stops at the first generation or stagnation budget and rejects later steps', () => {
    const byGeneration = tspEvolution(
      baseInstance,
      options(splitmix32(5), {
        crossoverRate: 0,
        mutationRate: 0,
        maxGenerations: 3,
        maxGenerationsWithoutImprovement: 100,
        localSearchInterval: undefined,
        parentSelection: sequentialParents,
      }),
    )
    expect(byGeneration.run().generation).toBe(3)
    expect(byGeneration.isComplete()).toBe(true)
    expect(() => byGeneration.step()).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/problem-tsp', code: 'EVOLUTION_COMPLETE' }),
    )
    expect(() => byGeneration.step()).toThrow(TspInvalidInputError)

    const byStagnation = tspEvolution(
      baseInstance,
      options(splitmix32(6), {
        crossoverRate: 0,
        mutationRate: 0,
        maxGenerations: 100,
        maxGenerationsWithoutImprovement: 1,
        localSearchInterval: undefined,
        parentSelection: sequentialParents,
      }),
    )
    expect(byStagnation.run()).toMatchObject({ generation: 1, generationsWithoutImprovement: 1 })
  })

  it('makes run equivalent to repeated steps from the same source', () => {
    const viaRun = tspEvolution(baseInstance, options(splitmix32(42)))
    const viaSteps = tspEvolution(baseInstance, options(splitmix32(42)))
    const runResult = viaRun.run()

    while (!viaSteps.isComplete()) {
      viaSteps.step()
    }

    expect(runResult).toEqual(viaSteps.snapshot())
  })

  it.each([
    { override: { populationSize: 3 }, expectedCode: 'INVALID_POPULATION_SIZE' },
    { override: { populationSize: 2 ** 53 }, expectedCode: 'INVALID_POPULATION_SIZE' },
    { override: { offspringSize: 3 }, expectedCode: 'INVALID_OFFSPRING_SIZE' },
    { override: { tournamentSize: 0 }, expectedCode: 'INVALID_TOURNAMENT_SIZE' },
    { override: { crossoverRate: Number.NaN }, expectedCode: 'INVALID_RATE' },
    { override: { mutationRate: 2 }, expectedCode: 'INVALID_RATE' },
    { override: { maxGenerations: -1 }, expectedCode: 'INVALID_GENERATION_BUDGET' },
    {
      override: { maxGenerationsWithoutImprovement: 1.5 },
      expectedCode: 'INVALID_GENERATION_BUDGET',
    },
    { override: { localSearchInterval: 0 }, expectedCode: 'INVALID_LOCAL_SEARCH_INTERVAL' },
    { override: { random: 'not-a-function' }, expectedCode: 'INVALID_RANDOM_SOURCE' },
    { override: { parentSelection: 1 }, expectedCode: 'INVALID_POLICY' },
    { override: { mutation: null }, expectedCode: 'INVALID_POLICY' },
    { override: { localSearch: 'invalid' }, expectedCode: 'INVALID_POLICY' },
  ])('rejects invalid options before consuming randomness: $expectedCode', ({ override, expectedCode }) => {
    let calls = 0
    const invalidOptions = options(() => {
      calls += 1
      return 0
    }, override as Partial<TspEvolutionOptions>)

    expect(() => tspEvolution(baseInstance, invalidOptions)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/problem-tsp', code: expectedCode }),
    )
    expect(calls).toBe(0)
  })

  test('holds its generation invariants across generated operation sequences', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.array(fc.constantFrom<'step' | 'snapshot' | 'isComplete'>('step', 'snapshot', 'isComplete'), {
          minLength: 1,
          maxLength: 20,
        }),
        (seed, operations) => {
          // Stagnation can never exceed the generation count, so matching both budgets makes
          // completion a function of the generation count alone and keeps the invariant well posed.
          const solver = tspEvolution(
            baseInstance,
            options(splitmix32(seed), { maxGenerations: 8, maxGenerationsWithoutImprovement: 8 }),
          )
          let expectedGeneration = 0
          let bestSoFar = Number.POSITIVE_INFINITY

          for (const operation of operations) {
            if (operation === 'isComplete') {
              if (solver.isComplete() !== expectedGeneration >= 8) {
                return false
              }

              continue
            }

            if (operation === 'snapshot') {
              // Reading state never advances the solver.
              if (solver.snapshot().generation !== expectedGeneration) {
                return false
              }

              continue
            }

            if (solver.isComplete()) {
              // A completed solver must refuse to step rather than silently advance.
              try {
                solver.step()
                return false
              } catch (error) {
                if (!(error instanceof TspInvalidInputError) || error.code !== 'EVOLUTION_COMPLETE') {
                  return false
                }

                continue
              }
            }

            const generation = solver.step()
            expectedGeneration += 1

            if (generation.generation !== expectedGeneration || generation.bestCost > bestSoFar) {
              return false
            }

            bestSoFar = generation.bestCost

            if (
              generation.bestCost > generation.generationBestCost ||
              generation.bestCost !== tourCost(baseInstance, generation.bestTour) ||
              !Object.isFrozen(generation)
            ) {
              return false
            }
          }

          return true
        },
      ),
    )
  })

  it('completes a generation for a population past the former exponential-weight ceiling', () => {
    const solver = tspEvolution(baseInstance, options(splitmix32(3), { populationSize: 800, offspringSize: 800 }))

    expect(() => solver.step()).not.toThrow()
    expectGeneration(baseInstance, solver.snapshot())
  })

  it('rejects a mid-run rate draw outside [0, 1) with the package random-source code', () => {
    let poisoned = false
    const source = splitmix32(5)
    // Sequential parents and disabled local search consume no randomness, so the first draw after
    // construction is the crossover rate decision, which the TSP layer validates itself.
    const solver = tspEvolution(
      baseInstance,
      options(() => (poisoned ? 1 : source()), {
        parentSelection: sequentialParents,
        localSearchInterval: undefined,
      }),
    )

    poisoned = true

    expect(() => solver.step()).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/problem-tsp', code: 'INVALID_RANDOM_SOURCE' }),
    )
  })

  it('surfaces a prng source failure raised beneath the sampling layer', () => {
    let poisoned = false
    const source = splitmix32(7)
    // Tournament selection samples indices first, so prng validates the poisoned draw before the
    // TSP layer sees it. step() therefore documents a cross-package throw.
    const solver = tspEvolution(
      baseInstance,
      options(() => (poisoned ? 1 : source())),
    )

    poisoned = true

    expect(() => solver.step()).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
  })

  it('rejects an invalid parent-selection result without advancing the snapshot', () => {
    const solver = tspEvolution(
      baseInstance,
      options(splitmix32(9), {
        parentSelection: () => () => [],
        localSearchInterval: undefined,
      }),
    )
    const initial = solver.snapshot()

    expect(() => solver.step()).toThrowError(expect.objectContaining({ code: 'INVALID_POLICY' }))
    expect(solver.snapshot()).toBe(initial)
  })

  test('preserves generation invariants and deterministic replay', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.array(fc.record({ x: fc.integer({ min: -100, max: 100 }), y: fc.integer({ min: -100, max: 100 }) }), {
          minLength: 3,
          maxLength: 8,
        }),
        (seed, points) => {
          const instance = tspInstance('generated', points)
          const observedPopulationSizes: number[] = []
          const parents: ParentSelectionFactory = (tournamentSize) => {
            const select = sequentialParents(tournamentSize)
            return (random, costs, selectionSize) => {
              observedPopulationSizes.push(costs.length)
              return select(random, costs, selectionSize)
            }
          }
          const makeSolver = () =>
            tspEvolution(
              instance,
              options(splitmix32(seed), {
                maxGenerations: 3,
                maxGenerationsWithoutImprovement: 3,
                localSearchInterval: 1,
                localSearchAttempts: LocalSearchAttempts.make(1),
                parentSelection: parents,
              }),
            )
          const left = makeSolver()
          const right = makeSolver()
          let previousBest = left.snapshot().bestCost

          while (!left.isComplete()) {
            const generation = left.step()
            expectGeneration(instance, generation)

            if (generation.bestCost > previousBest) {
              return false
            }

            previousBest = generation.bestCost
          }

          const rightResult = right.run()
          return (
            JSON.stringify(left.snapshot()) === JSON.stringify(rightResult) &&
            observedPopulationSizes.every((size) => size === 4)
          )
        },
      ),
    )
  })
})

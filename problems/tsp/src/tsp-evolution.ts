import type { LocalSearchAttempts } from './local-search-attempts'
import { evolution } from 'knotkit/evolution'
import type { EvolutionContext } from 'knotkit/evolution'
import type { RandomSource } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'
import { TspInvalidInputError } from './errors'
import {
  inversionTourMutation,
  orderTourCrossover,
  sampledBestOfFourLocalSearch,
  sampleTourOperatorPair,
  selectRankedSurvivors,
  tournamentParentSelection,
} from './injectables'
import type { LocalSearch, LocalSearchResult, ParentSelectionFactory, TourMutation } from './injection'
import {
  assertGenerationBudget,
  assertLocalSearchInterval,
  assertLocalSearchResult,
  assertOffspringSize,
  assertParentIndices,
  assertPolicy,
  assertPopulationSize,
  assertRandomSource,
  assertRate,
  assertTspInstance,
  assertTspTournamentSize,
  drawUnitInterval,
} from './internal/validation'
import { uncheckedTourCost } from './internal/tour-math'
import { canonicalTour } from './tour'
import type { Tour } from './tour'
import { tspGeneration } from './tsp-generation'
import type { EvaluatedTour, TspGeneration, TspOperatorCounts } from './tsp-generation'
import { farthestInsertion } from './farthest-insertion'
import { tspInstance } from './tsp-instance'
import type { TspInstance } from './tsp-instance'

/** Options controlling one deterministic TSP evolution. */
export interface TspEvolutionOptions {
  readonly random: RandomSource

  /** An even count of at least 2. Survivors are drawn from finite `-rank` log-weights, so no upper bound applies. */
  readonly populationSize: number
  readonly offspringSize: number
  readonly tournamentSize: number
  readonly crossoverRate: number
  readonly mutationRate: number
  readonly maxGenerations: number
  readonly maxGenerationsWithoutImprovement: number
  readonly localSearchInterval: number | undefined
  readonly localSearchAttempts: LocalSearchAttempts
  readonly parentSelection?: ParentSelectionFactory
  readonly mutation?: TourMutation
  readonly localSearch?: LocalSearch
}

/** A closure-backed deterministic TSP solver. */
export interface TspEvolution {
  readonly kind: 'tsp-evolution'

  /** Return the frozen current generation without consuming randomness. */
  snapshot(): TspGeneration

  /**
   * Advance exactly one generation.
   *
   * @throws {TspInvalidInputError} With code `EVOLUTION_COMPLETE` after either configured stop budget is reached,
   * or an input/policy code when an injected dependency violates its contract.
   * @throws {EvolutionInvalidInputError} With code `INVALID_SCORE` when a tour evaluates to a non-finite cost.
   * @throws {SamplingInvalidInputError} With a sampling code such as `INSUFFICIENT_POSITIVE_WEIGHT` when an injected
   * policy requests more distinct eligible indices than its weights supply. Default survivor selection ranks every
   * candidate with a finite log-weight, so it cannot raise this.
   * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the random source leaves `[0, 1)`.
   */
  step(): TspGeneration

  /**
   * Run until the first configured generation or stagnation budget is reached.
   *
   * @throws {TspInvalidInputError} With an input or policy code when an injected dependency violates its contract.
   * @throws {EvolutionInvalidInputError} With code `INVALID_SCORE` when a tour evaluates to a non-finite cost.
   * @throws {SamplingInvalidInputError} With a sampling code when survivor or parent selection cannot be served.
   * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the random source leaves `[0, 1)`.
   */
  run(): TspGeneration

  /** Report whether either configured stop budget has been reached. */
  isComplete(): boolean
}

const ZERO_COUNTS: TspOperatorCounts = Object.freeze({
  crossovers: 0,
  mutations: 0,
  localSearchImprovements: 0,
})

function sameTour(left: Tour, right: Tour): boolean {
  return left.length === right.length && left.every((city, index) => city === right[index])
}

function evaluatedTour(instance: TspInstance, tour: Tour): EvaluatedTour {
  // canonicalTour has already proven the instance and the permutation, so costing the tour it
  // returns does not need to walk every point and every city a second time.
  const frozenTour = canonicalTour(instance, tour)

  return Object.freeze({ tour: frozenTour, cost: uncheckedTourCost(instance, frozenTour) })
}

function initialPopulation(
  instance: TspInstance,
  populationSize: number,
  random: RandomSource,
): readonly EvaluatedTour[] {
  const seed = evaluatedTour(instance, farthestInsertion(instance))
  const population: EvaluatedTour[] = [seed]

  while (population.length < populationSize) {
    population.push(evaluatedTour(instance, [0, ...shuffled(random, seed.tour.slice(1))]))
  }

  return population
}

interface ReproductionOptions {
  readonly instance: TspInstance
  readonly random: RandomSource
  readonly offspringSize: number
  readonly crossoverRate: number
  readonly mutationRate: number
  readonly localSearchInterval: number | undefined
  readonly localSearchAttempts: LocalSearchAttempts
  readonly selectParents: ReturnType<ParentSelectionFactory>
  readonly mutation: TourMutation
  readonly localSearch: LocalSearch
}

function applyLocalSearch(
  options: ReproductionOptions,
  nextGeneration: number,
  offspring: readonly EvaluatedTour[],
): readonly [readonly EvaluatedTour[], number] {
  if (options.localSearchInterval === undefined || nextGeneration % options.localSearchInterval !== 0) {
    return [offspring, 0]
  }

  const improved: EvaluatedTour[] = []

  let improvementCount = 0

  for (const candidate of offspring) {
    const result: LocalSearchResult = options.localSearch(
      options.instance,
      candidate.tour,
      options.random,
      options.localSearchAttempts,
    )

    assertLocalSearchResult(result, options.localSearchAttempts)
    improved.push(evaluatedTour(options.instance, result.tour))
    improvementCount += result.improvements
  }

  return [improved, improvementCount]
}

function selectSurvivors(
  random: RandomSource,
  populationSize: number,
  offspring: readonly EvaluatedTour[],
  previousElite: EvaluatedTour,
): readonly EvaluatedTour[] {
  const costs = offspring.map(({ cost }) => cost)
  const selectedIndices = selectRankedSurvivors(random, costs, populationSize)
  const survivors = selectedIndices.map((index) => offspring[index])

  if (survivors.some((candidate) => sameTour(candidate.tour, previousElite.tour))) {
    return survivors
  }

  let worstPosition = 0
  let worstCost = survivors[0].cost

  for (let position = 1; position < survivors.length; position += 1) {
    const { cost } = survivors[position]

    if (cost > worstCost) {
      worstPosition = position
      worstCost = cost
    }
  }

  if (previousElite.cost < worstCost) {
    survivors[worstPosition] = previousElite
  }

  return survivors
}

interface TspEvolutionGenerationState {
  readonly population: readonly EvaluatedTour[]
  readonly counts: TspOperatorCounts
}

function nextTspPopulation(
  context: EvolutionContext<EvaluatedTour>,
  options: ReproductionOptions,
  populationSize: number,
): TspEvolutionGenerationState {
  const costs = context.snapshot.population.map(({ score }) => score)
  const parentIndices = options.selectParents(options.random, costs, options.offspringSize)

  assertParentIndices(parentIndices, options.offspringSize, context.snapshot.population.length)
  const offspring: EvaluatedTour[] = []

  let crossovers = 0
  let mutations = 0

  for (let parentPosition = 0; parentPosition < parentIndices.length; parentPosition += 2) {
    const firstParent = context.snapshot.population[parentIndices[parentPosition]].value.tour
    const secondParent = context.snapshot.population[parentIndices[parentPosition + 1]].value.tour

    let children: readonly [Tour, Tour]

    if (drawUnitInterval(options.random) < options.crossoverRate) {
      children = orderTourCrossover(options.random, firstParent, secondParent)
      crossovers += 1
    } else {
      children = [canonicalTour(options.instance, firstParent), canonicalTour(options.instance, secondParent)]
    }

    for (const child of children) {
      let nextChild = child

      if (drawUnitInterval(options.random) < options.mutationRate) {
        const [first, second] = sampleTourOperatorPair(options.random, options.instance.points.length)

        nextChild = options.mutation(child, first, second)
        mutations += 1
      }

      offspring.push(evaluatedTour(options.instance, nextChild))
    }
  }

  const [locallyImproved, localSearchImprovements] = applyLocalSearch(
    options,
    context.snapshot.generation + 1,
    offspring,
  )
  const population = selectSurvivors(options.random, populationSize, locallyImproved, context.snapshot.best.value)

  return {
    population,
    counts: Object.freeze({ crossovers, mutations, localSearchImprovements }),
  }
}

/**
 * Create a deterministic TSP evolution around the generic population engine.
 *
 * All options and policies are validated before the initial population consumes randomness. Generation zero uses
 * the farthest-insertion seed plus shuffled suffixes. Every public record and retained tour is frozen.
 *
 * @throws {TspInvalidInputError} With a package-specific instance, option, policy, random-source, or completion
 * code when construction or a requested step violates the solver contract.
 */
export function tspEvolution(instance: TspInstance, options: TspEvolutionOptions): TspEvolution {
  assertTspInstance(instance)
  assertRandomSource(options.random)
  assertPopulationSize(options.populationSize)
  assertOffspringSize(options.offspringSize, options.populationSize)
  assertTspTournamentSize(options.tournamentSize, options.populationSize)
  assertRate(options.crossoverRate, 'crossoverRate')
  assertRate(options.mutationRate, 'mutationRate')
  assertGenerationBudget(options.maxGenerations, 'maxGenerations')
  assertGenerationBudget(options.maxGenerationsWithoutImprovement, 'maxGenerationsWithoutImprovement')
  assertLocalSearchInterval(options.localSearchInterval)

  const parentSelection = options.parentSelection === undefined ? tournamentParentSelection : options.parentSelection
  const mutation = options.mutation === undefined ? inversionTourMutation : options.mutation
  const localSearch = options.localSearch === undefined ? sampledBestOfFourLocalSearch : options.localSearch

  assertPolicy(parentSelection, 'parentSelection')
  assertPolicy(mutation, 'mutation')
  assertPolicy(localSearch, 'localSearch')

  const ownedInstance = tspInstance(instance.name, instance.points)
  const reproductionOptions: ReproductionOptions = {
    instance: ownedInstance,
    random: options.random,
    offspringSize: options.offspringSize,
    crossoverRate: options.crossoverRate,
    mutationRate: options.mutationRate,
    localSearchInterval: options.localSearchInterval,
    localSearchAttempts: options.localSearchAttempts,
    selectParents: parentSelection(options.tournamentSize),
    mutation,
    localSearch,
  }

  assertPolicy(reproductionOptions.selectParents, 'configured parentSelection')

  let pendingCounts = ZERO_COUNTS
  const engine = evolution<EvaluatedTour>({
    initialPopulation: initialPopulation(ownedInstance, options.populationSize, options.random),
    evaluate: ({ cost }) => cost,
    objective: 'minimize',
    random: options.random,
    nextPopulation: (context) => {
      const next = nextTspPopulation(context, reproductionOptions, options.populationSize)

      pendingCounts = next.counts
      return next.population
    },
  })

  let current = tspGeneration(engine.snapshot(), ZERO_COUNTS)

  function complete(): boolean {
    const snapshot = engine.snapshot()

    return (
      snapshot.generation >= options.maxGenerations ||
      snapshot.generationsWithoutImprovement >= options.maxGenerationsWithoutImprovement
    )
  }

  function advance(): TspGeneration {
    if (complete()) {
      throw new TspInvalidInputError('EVOLUTION_COMPLETE', 'Cannot step a completed TSP evolution')
    }

    const snapshot = engine.step()

    current = tspGeneration(snapshot, pendingCounts)
    return current
  }

  return Object.freeze({
    kind: 'tsp-evolution',

    snapshot(): TspGeneration {
      return current
    },

    step(): TspGeneration {
      return advance()
    },

    run(): TspGeneration {
      while (!complete()) {
        advance()
      }

      return current
    },

    isComplete(): boolean {
      return complete()
    },
  })
}

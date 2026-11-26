import type { RandomSource } from 'knotkit/prng'
import {
  assertFiniteScore,
  assertGenerationCount,
  assertObjective,
  copyNonEmptyPopulation,
} from './internal/validation'
import type { NonEmptyReadonlyArray } from './internal/validation'
import { compareScores, isBetterScore } from './objective'
import type { Objective } from './objective'

/** One candidate paired with the finite score returned by the configured evaluator. */
export interface EvaluatedCandidate<T> {
  readonly value: T
  readonly score: number
}

/** The complete current state and bounded summary retained by an evolution engine. */
export interface EvolutionSnapshot<T> {
  readonly kind: 'evolution-snapshot'
  readonly generation: number
  readonly population: readonly EvaluatedCandidate<T>[]
  readonly generationBest: EvaluatedCandidate<T>
  readonly best: EvaluatedCandidate<T>
  readonly meanScore: number
  readonly worstScore: number
  readonly generationsWithoutImprovement: number
}

/** The current immutable snapshot and caller-owned random source supplied to a population policy. */
export interface EvolutionContext<T> {
  readonly snapshot: EvolutionSnapshot<T>
  readonly random: RandomSource
}

/** Inputs required to construct a deterministic population evolution. */
export interface EvolutionOptions<T> {
  readonly initialPopulation: readonly T[]
  readonly evaluate: (candidate: T) => number
  readonly objective: Objective
  readonly random: RandomSource
  readonly nextPopulation: (context: EvolutionContext<T>) => readonly T[]
}

/** A closure-backed evolution engine with no retained intermediate trace. */
export interface Evolution<T> {
  readonly kind: 'evolution'

  /** Return the frozen current snapshot without evaluating, advancing, or consuming randomness. */
  snapshot(): EvolutionSnapshot<T>

  /**
   * Produce and evaluate exactly one next population, then return its frozen snapshot.
   *
   * @throws {EvolutionInvalidInputError} With code `EMPTY_POPULATION` when the policy returns no candidates,
   * or `INVALID_SCORE` when evaluation returns a non-finite score.
   */
  step(): EvolutionSnapshot<T>

  /**
   * Execute exactly `generations` steps without retaining intermediate snapshots.
   *
   * @throws {EvolutionInvalidInputError} With code `INVALID_GENERATION_COUNT` when the count is not a
   * non-negative safe integer, `EMPTY_POPULATION` when a policy returns no candidates, or `INVALID_SCORE`
   * when evaluation returns a non-finite score.
   */
  run(generations: number): EvolutionSnapshot<T>
}

function evaluatePopulation<T>(
  population: NonEmptyReadonlyArray<T>,
  evaluate: (candidate: T) => number,
): NonEmptyReadonlyArray<EvaluatedCandidate<T>> {
  const [first] = population
  const firstScore = evaluate(first)

  assertFiniteScore(firstScore, 0)

  const evaluated: [EvaluatedCandidate<T>, ...EvaluatedCandidate<T>[]] = [
    Object.freeze({ value: first, score: firstScore }),
  ]

  for (let index = 1; index < population.length; index += 1) {
    const value = population[index]
    const score = evaluate(value)

    assertFiniteScore(score, index)
    evaluated.push(Object.freeze({ value, score }))
  }

  return Object.freeze(evaluated)
}

function bestCandidate<T>(
  population: NonEmptyReadonlyArray<EvaluatedCandidate<T>>,
  objective: Objective,
): EvaluatedCandidate<T> {
  const [first] = population

  let best = first

  for (let index = 1; index < population.length; index += 1) {
    const candidate = population[index]

    if (isBetterScore(candidate.score, best.score, objective)) {
      best = candidate
    }
  }

  return best
}

function worstScore<T>(population: NonEmptyReadonlyArray<EvaluatedCandidate<T>>, objective: Objective): number {
  const [first] = population

  let worst = first.score

  for (let index = 1; index < population.length; index += 1) {
    const { score } = population[index]

    if (compareScores(score, worst, objective) > 0) {
      worst = score
    }
  }

  return worst
}

function meanScore<T>(population: NonEmptyReadonlyArray<EvaluatedCandidate<T>>): number {
  let mean = 0

  for (const candidate of population) {
    mean += candidate.score / population.length
  }

  return mean
}

function createSnapshot<T>(
  generation: number,
  population: NonEmptyReadonlyArray<EvaluatedCandidate<T>>,
  objective: Objective,
  previous?: EvolutionSnapshot<T>,
): EvolutionSnapshot<T> {
  const generationBest = bestCandidate(population, objective)

  let best = generationBest
  let generationsWithoutImprovement = 0

  if (previous !== undefined && !isBetterScore(generationBest.score, previous.best.score, objective)) {
    best = previous.best
    generationsWithoutImprovement = previous.generationsWithoutImprovement + 1
  }

  return Object.freeze({
    kind: 'evolution-snapshot',
    generation,
    population,
    generationBest,
    best,
    meanScore: meanScore(population),
    worstScore: worstScore(population, objective),
    generationsWithoutImprovement,
  })
}

/**
 * Create a deterministic population evolution backed by closure state.
 *
 * Construction copies the initial array and evaluates every candidate exactly once. Each `step()` calls
 * `nextPopulation` exactly once and evaluates each returned candidate exactly once. Equal scores retain the first
 * best candidate encountered, including across generations. Snapshot arrays and wrapper records are frozen, but
 * arbitrary candidate values are not cloned or deep-frozen; callers and policies must treat them as immutable.
 * Randomness is consumed only by the caller's policy through the injected source. Callback exceptions pass through
 * unchanged.
 *
 * @throws {EvolutionInvalidInputError} With code `EMPTY_POPULATION` when the initial population is empty,
 * `INVALID_OBJECTIVE` when the objective is unsupported, or `INVALID_SCORE` when evaluation returns a non-finite
 * score.
 */
export function evolution<T>(options: EvolutionOptions<T>): Evolution<T> {
  assertObjective(options.objective)

  const initialPopulation = copyNonEmptyPopulation(options.initialPopulation)

  let current = createSnapshot(0, evaluatePopulation(initialPopulation, options.evaluate), options.objective)

  function advance(): EvolutionSnapshot<T> {
    const context = Object.freeze({ snapshot: current, random: options.random })
    const nextPopulation = copyNonEmptyPopulation(options.nextPopulation(context))

    current = createSnapshot(
      current.generation + 1,
      evaluatePopulation(nextPopulation, options.evaluate),
      options.objective,
      current,
    )
    return current
  }

  return Object.freeze({
    kind: 'evolution',

    snapshot(): EvolutionSnapshot<T> {
      return current
    },

    step(): EvolutionSnapshot<T> {
      return advance()
    },

    run(generations: number): EvolutionSnapshot<T> {
      assertGenerationCount(generations)

      for (let index = 0; index < generations; index += 1) {
        advance()
      }

      return current
    },
  })
}

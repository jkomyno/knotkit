import { EvolutionInvalidInputError } from '../errors'
import type { Objective } from '../objective'

export type NonEmptyReadonlyArray<T> = readonly [T, ...T[]]

export function assertNonEmptyPopulation<T>(population: readonly T[]): asserts population is NonEmptyReadonlyArray<T> {
  if (population.length === 0) {
    throw new EvolutionInvalidInputError('EMPTY_POPULATION', 'population must contain at least one candidate')
  }
}

export function copyNonEmptyPopulation<T>(population: readonly T[]): [T, ...T[]] {
  assertNonEmptyPopulation(population)
  const [first, ...rest] = population

  return [first, ...rest]
}

export function assertGenerationCount(generations: number): void {
  if (!Number.isSafeInteger(generations) || generations < 0) {
    throw new EvolutionInvalidInputError(
      'INVALID_GENERATION_COUNT',
      'generation count must be a non-negative safe integer',
    )
  }
}

export function assertFiniteScore(score: number, index: number): void {
  if (!Number.isFinite(score)) {
    throw new EvolutionInvalidInputError('INVALID_SCORE', `score at index ${index} must be finite`)
  }
}

export function assertScores(scores: readonly number[]): asserts scores is NonEmptyReadonlyArray<number> {
  assertNonEmptyPopulation(scores)

  for (let index = 0; index < scores.length; index += 1) {
    assertFiniteScore(scores[index] ?? Number.NaN, index)
  }
}

export function assertObjective(objective: Objective): void {
  if (objective !== 'minimize' && objective !== 'maximize') {
    throw new EvolutionInvalidInputError('INVALID_OBJECTIVE', 'objective must be either minimize or maximize')
  }
}

export function assertSelectionSize(selectionSize: number): void {
  if (!Number.isSafeInteger(selectionSize) || selectionSize < 0) {
    throw new EvolutionInvalidInputError('INVALID_SELECTION_SIZE', 'selection size must be a non-negative safe integer')
  }
}

export function assertTournamentSize(tournamentSize: number, populationSize: number): void {
  if (!Number.isSafeInteger(tournamentSize) || tournamentSize < 1 || tournamentSize > populationSize) {
    throw new EvolutionInvalidInputError(
      'INVALID_TOURNAMENT_SIZE',
      'tournament size must be a safe integer between 1 and the population size',
    )
  }
}

export function assertPermutation(values: readonly unknown[]): void {
  if (!Array.isArray(values)) {
    throw new EvolutionInvalidInputError('INVALID_PERMUTATION', 'permutation must be an array')
  }
}

export function assertIndex(index: number, length: number): void {
  if (!Number.isSafeInteger(index) || index < 0 || index >= length) {
    throw new EvolutionInvalidInputError('INVALID_INDEX', 'index must be a safe integer inside the permutation')
  }
}

export function assertAscendingIndices(first: number, second: number): void {
  if (first > second) {
    throw new EvolutionInvalidInputError('INVALID_INDEX', 'first index must not exceed second index')
  }
}

export function assertCut(cut: readonly [number, number], length: number): void {
  if (!Array.isArray(cut) || cut.length !== 2) {
    throw new EvolutionInvalidInputError('INVALID_CUT', 'cut must be an ascending inclusive pair inside both parents')
  }

  const [first, second] = cut

  if (
    !Number.isSafeInteger(first) ||
    !Number.isSafeInteger(second) ||
    first < 0 ||
    first > second ||
    second >= length
  ) {
    throw new EvolutionInvalidInputError('INVALID_CUT', 'cut must be an ascending inclusive pair inside both parents')
  }
}

export function assertSharedUniqueDomain<T>(first: readonly T[], second: readonly T[]): void {
  const firstDomain = new Set(first)
  const secondDomain = new Set(second)

  if (firstDomain.size !== first.length || secondDomain.size !== second.length) {
    throw new EvolutionInvalidInputError('DUPLICATE_ELEMENT', 'order-crossover parents must contain unique elements')
  }

  if (first.length !== second.length || firstDomain.size !== secondDomain.size) {
    throw new EvolutionInvalidInputError(
      'UNEQUAL_PARENT_DOMAIN',
      'order-crossover parents must contain the same elements',
    )
  }

  for (const value of firstDomain) {
    if (!secondDomain.has(value)) {
      throw new EvolutionInvalidInputError(
        'UNEQUAL_PARENT_DOMAIN',
        'order-crossover parents must contain the same elements',
      )
    }
  }
}

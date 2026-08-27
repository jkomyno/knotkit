import {
  exponentialRankLogWeights,
  inversionMutation,
  orderCrossover,
  rankSelection,
  rotateLeftMutation,
  rotateRightMutation,
  swapMutation,
  tournamentSelection,
} from '@knotkit/evolution'
import type { RandomSource } from '@knotkit/prng'
import { samplePair, weightedSampleFromLogWeights } from '@knotkit/sampling'
import { inversionDelta, rotateLeftDelta, rotateRightDelta, swapDelta } from './internal/tour-math'
import { assertLocalSearchAttempts } from './internal/validation'
import type { LocalSearch, LocalSearchResult, ParentSelectionFactory, TourMutation } from './injection'
import { canonicalTour } from './tour'
import type { Tour } from './tour'

/** Configure tournament selection for minimization costs. */
export const tournamentParentSelection: ParentSelectionFactory = (tournamentSize) => (random, costs, selectionSize) =>
  tournamentSelection(random, costs, selectionSize, tournamentSize, 'minimize')

/** Configure exponential-rank selection for minimization costs. */
export const exponentialRankParentSelection: ParentSelectionFactory =
  (_tournamentSize) => (random, costs, selectionSize) =>
    rankSelection(random, costs, selectionSize, 'minimize')

/** Apply an immutable swap. */
export const swapTourMutation: TourMutation = (tour, first, second) => Object.freeze(swapMutation(tour, first, second))

/** Apply an immutable one-position left rotation. */
export const leftRotationTourMutation: TourMutation = (tour, first, second) =>
  Object.freeze(rotateLeftMutation(tour, first, second))

/** Apply an immutable one-position right rotation. */
export const rightRotationTourMutation: TourMutation = (tour, first, second) =>
  Object.freeze(rotateRightMutation(tour, first, second))

/** Apply an immutable inversion. */
export const inversionTourMutation: TourMutation = (tour, first, second) =>
  Object.freeze(inversionMutation(tour, first, second))

/**
 * Leave a tour unchanged without consuming randomness.
 *
 * @throws {TspInvalidInputError} With code `INVALID_LOCAL_SEARCH_ATTEMPTS` for a negative or unsafe attempt count,
 * or with `INVALID_INSTANCE`, `TOO_FEW_POINTS`, or `INVALID_TOUR` from {@link canonicalTour}.
 */
export const disabledLocalSearch: LocalSearch = (instance, tour, _random, attempts): LocalSearchResult => {
  assertLocalSearchAttempts(attempts)
  return Object.freeze({ tour: canonicalTour(instance, tour), improvements: 0 })
}

/**
 * The preset order local search descends through, each paired with the closed-form cost change its
 * move produces. Pairing them keeps the accepted move and its cost in step.
 */
const BEST_OF_FOUR_MOVES = [
  { apply: swapTourMutation, delta: swapDelta },
  { apply: leftRotationTourMutation, delta: rotateLeftDelta },
  { apply: rightRotationTourMutation, delta: rotateRightDelta },
  { apply: inversionTourMutation, delta: inversionDelta },
] as const

/**
 * Descend through the cheapest of four immutable mutations for each sampled pair.
 *
 * Exactly `attempts` pairs are sampled from the nonzero tour positions. A move is accepted only on strict cost
 * improvement, and equal neighbor costs retain the first mutation in the preset order.
 *
 * Each candidate is scored by its closed-form cost delta rather than by recosting a materialized neighbor, so an
 * attempt is O(1) and only an accepted move allocates. Comparing deltas against zero orders the candidates exactly
 * as comparing their full costs against the current cost, so the accepted move is unchanged.
 *
 * @throws {TspInvalidInputError} With an instance, tour, or local-search option code when an input is invalid.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the random source leaves `[0, 1)`.
 */
export const sampledBestOfFourLocalSearch: LocalSearch = (instance, tour, random, attempts): LocalSearchResult => {
  assertLocalSearchAttempts(attempts)
  let current = canonicalTour(instance, tour)
  let improvements = 0

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const [first, second] = samplePair(random, 1, current.length)
    let bestMove: TourMutation | undefined
    let bestDelta = 0

    for (const move of BEST_OF_FOUR_MOVES) {
      const delta = move.delta(instance, current, first, second)

      if (delta < bestDelta) {
        bestMove = move.apply
        bestDelta = delta
      }
    }

    if (bestMove !== undefined) {
      current = bestMove(current, first, second)
      improvements += 1
    }
  }

  return Object.freeze({ tour: current, improvements })
}

/** Every parent-selection implementation used by tests, examples, and benchmarks. */
export const PARENT_SELECTION_PRESETS: Readonly<Record<string, ParentSelectionFactory>> = Object.freeze({
  tournament: tournamentParentSelection,
  exponentialRank: exponentialRankParentSelection,
})

/** Every immutable tour mutation used by tests, local search, and benchmarks. */
export const MUTATION_PRESETS: Readonly<Record<string, TourMutation>> = Object.freeze({
  swap: swapTourMutation,
  leftRotation: leftRotationTourMutation,
  rightRotation: rightRotationTourMutation,
  inversion: inversionTourMutation,
})

/** Every local-improvement policy used by tests and benchmarks. */
export const LOCAL_SEARCH_PRESETS: Readonly<Record<string, LocalSearch>> = Object.freeze({
  disabled: disabledLocalSearch,
  sampledBestOfFour: sampledBestOfFourLocalSearch,
})

/** Rank log-weights used for survivor selection, kept here so concrete package imports live in one module. */
function survivorRankLogWeights(costs: readonly number[]): readonly number[] {
  return exponentialRankLogWeights(costs, 'minimize')
}

/** Sample the ascending nonzero pair used by crossover, mutation, and local improvement. */
export function sampleTourOperatorPair(random: RandomSource, tourSize: number): readonly [number, number] {
  return samplePair(random, 1, tourSize)
}

/** Apply order crossover over one sampled nonzero segment. */
export function orderTourCrossover(random: RandomSource, first: Tour, second: Tour): readonly [Tour, Tour] {
  const [cutStart, cutEnd] = sampleTourOperatorPair(random, first.length)
  const [firstChild, secondChild] = orderCrossover(first, second, [cutStart, cutEnd])
  return Object.freeze([Object.freeze(firstChild), Object.freeze(secondChild)])
}

/** Select survivor indices without replacement from exponential minimization ranks. */
export function selectRankedSurvivors(
  random: RandomSource,
  costs: readonly number[],
  selectionSize: number,
): readonly number[] {
  return weightedSampleFromLogWeights(random, survivorRankLogWeights(costs), selectionSize)
}

import type { LocalSearchAttempts } from './local-search-attempts'
import type { RandomSource } from '@knotkit/prng'
import type { Tour } from './tour'
import type { TspInstance } from './tsp-instance'

/** Select source indices with replacement from a finite cost array. */
export type ParentSelection = (
  random: RandomSource,
  costs: readonly number[],
  selectionSize: number,
) => readonly number[]

/** Configure a parent selector with the solver's validated tournament size. */
export type ParentSelectionFactory = (tournamentSize: number) => ParentSelection

/** Apply one immutable permutation mutation to an ascending index pair. */
export type TourMutation = (tour: Tour, first: number, second: number) => Tour

/** The bounded result returned by a problem-local improvement policy. */
export interface LocalSearchResult {
  readonly tour: Tour
  readonly improvements: number
}

/** Improve a tour through at most the supplied count of sampled-pair attempts. */
export type LocalSearch = (
  instance: TspInstance,
  tour: Tour,
  random: RandomSource,
  attempts: LocalSearchAttempts,
) => LocalSearchResult

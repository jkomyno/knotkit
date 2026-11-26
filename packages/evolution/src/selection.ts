import type { RandomSource } from 'knotkit/prng'
import { sampleIndices, weightedChoice } from 'knotkit/sampling'
import { assertObjective, assertScores, assertSelectionSize, assertTournamentSize } from './internal/validation'
import type { NonEmptyReadonlyArray } from './internal/validation'
import { compareScores, isBetterScore } from './objective'
import type { Objective } from './objective'

function tournamentWinner(
  scores: NonEmptyReadonlyArray<number>,
  tournament: readonly number[],
  objective: Objective,
): number {
  // `tournament` is ascending and non-empty, so the first entry seeds the
  // comparison and equal scores keep the lowest source index.
  let winnerIndex = tournament[0]
  let winnerScore = scores[winnerIndex]

  for (const index of tournament) {
    const score = scores[index]

    if (isBetterScore(score, winnerScore, objective)) {
      winnerIndex = index
      winnerScore = score
    }
  }

  return winnerIndex
}

/**
 * Select source indices through independent tournaments.
 *
 * Candidates are distinct inside one tournament, but the same source index may win multiple tournaments. Tied
 * scores retain the first sampled index, which is the lowest source index because `sampleIndices` is canonical.
 * Inputs are not mutated. The result is a new array and randomness is consumed separately for every tournament.
 *
 * @throws {EvolutionInvalidInputError} With code `EMPTY_POPULATION` for no scores, `INVALID_SCORE` for a non-finite
 * score, `INVALID_SELECTION_SIZE` for a negative or unsafe selection size, `INVALID_TOURNAMENT_SIZE` for a size
 * outside `1..scores.length`, or `INVALID_OBJECTIVE` for an unsupported objective.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the random source returns a value outside
 * `[0, 1)`.
 */
export function tournamentSelection(
  random: RandomSource,
  scores: readonly number[],
  selectionSize: number,
  tournamentSize: number,
  objective: Objective,
): readonly number[] {
  assertScores(scores)
  assertSelectionSize(selectionSize)
  assertTournamentSize(tournamentSize, scores.length)
  assertObjective(objective)

  const selected: number[] = []

  for (let index = 0; index < selectionSize; index += 1) {
    const tournament = sampleIndices(random, scores.length, tournamentSize)

    selected.push(tournamentWinner(scores, tournament, objective))
  }

  return selected
}

function competitionRanksForValidatedScores(scores: NonEmptyReadonlyArray<number>, objective: Objective): number[] {
  const ranked = scores
    .map((score, index) => ({ index, score }))
    .toSorted((left, right) => compareScores(left.score, right.score, objective) || left.index - right.index)
  const ranks = scores.map(() => 0)

  let previousScore: number | undefined
  let rank = 0

  for (const [position, candidate] of ranked.entries()) {
    if (previousScore !== undefined && candidate.score !== previousScore) {
      rank = position
    }

    ranks[candidate.index] = rank
    previousScore = candidate.score
  }

  return ranks
}

function weightsForValidatedScores(scores: NonEmptyReadonlyArray<number>, objective: Objective): number[] {
  return competitionRanksForValidatedScores(scores, objective).map((rank) => Math.exp(-rank))
}

function logWeightsForValidatedScores(scores: NonEmptyReadonlyArray<number>, objective: Objective): number[] {
  // Negating rank zero would produce `-0`, which prints and serializes differently
  // from the `0` an equality assertion expects.
  return competitionRanksForValidatedScores(scores, objective).map((rank) => (rank === 0 ? 0 : -rank))
}

/**
 * Return exponential competition-rank weights aligned to the source scores.
 *
 * Rank zero is best and receives weight `Math.exp(-rank)`, so a one-candidate population returns `[1]`. Equal scores
 * share the rank of their first ordered position; the next distinct score's rank includes every preceding candidate.
 * Source index breaks sorting ties without changing tied weights. Very low-ranked weights may become zero only when
 * `Math.exp(-rank)` underflows. The input is not mutated.
 *
 * @throws {EvolutionInvalidInputError} With code `EMPTY_POPULATION` for no scores, `INVALID_SCORE` for a non-finite
 * score, or `INVALID_OBJECTIVE` for an unsupported objective.
 */
export function exponentialRankWeights(scores: readonly number[], objective: Objective): readonly number[] {
  assertScores(scores)
  assertObjective(objective)
  return weightsForValidatedScores(scores, objective)
}

/**
 * Return exponential competition-rank log-weights aligned to the source scores.
 *
 * Rank zero is best and receives log-weight `-rank`, so a one-candidate population returns `[0]`. Ranking, ties, and
 * validation match `exponentialRankWeights` exactly: `Math.exp` of every entry equals the matching weight. Every entry
 * is finite at any rank, so no candidate becomes ineligible through underflow, and the entry for rank zero is `0`
 * rather than `-0`. The input is not mutated.
 *
 * @throws {EvolutionInvalidInputError} With code `EMPTY_POPULATION` for no scores, `INVALID_SCORE` for a non-finite
 * score, or `INVALID_OBJECTIVE` for an unsupported objective.
 */
export function exponentialRankLogWeights(scores: readonly number[], objective: Objective): readonly number[] {
  assertScores(scores)
  assertObjective(objective)
  return logWeightsForValidatedScores(scores, objective)
}

/**
 * Select source indices with replacement from exponential competition-rank weights.
 *
 * Each result consumes one weighted-choice draw. Scores are validated and ranked once, remain unmodified, and the
 * returned indices refer to the original score order.
 *
 * @throws {EvolutionInvalidInputError} With code `EMPTY_POPULATION` for no scores, `INVALID_SCORE` for a non-finite
 * score, `INVALID_SELECTION_SIZE` for a negative or unsafe selection size, or `INVALID_OBJECTIVE` for an unsupported
 * objective.
 * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the random source returns a value outside
 * `[0, 1)`.
 */
export function rankSelection(
  random: RandomSource,
  scores: readonly number[],
  selectionSize: number,
  objective: Objective,
): readonly number[] {
  assertScores(scores)
  assertSelectionSize(selectionSize)
  assertObjective(objective)

  const weights = weightsForValidatedScores(scores, objective)
  const selected: number[] = []

  for (let index = 0; index < selectionSize; index += 1) {
    selected.push(weightedChoice(random, weights))
  }

  return selected
}

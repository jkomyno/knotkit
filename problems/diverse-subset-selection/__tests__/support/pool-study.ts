import { binomialCoefficient, combinations, factorial } from 'knotkit/combinatorics'
import { hypergeometricDistribution } from 'knotkit/distribution'
import type { RandomSource } from 'knotkit/prng'
import { weightedChoice } from 'knotkit/sampling'
import type { WeightedSubset } from './subset-oracle'

export interface PoolLaw {
  readonly target: readonly number[]
  readonly corrected: readonly number[]
  readonly uncorrected: readonly number[]
  readonly rankFailure: number
  readonly meanNormalizer: number
  readonly relativeVariance: number
}

function poolWeights(
  rows: readonly WeightedSubset[],
  counts: readonly number[],
  proposal: readonly number[],
  correct: boolean,
): readonly number[] {
  return rows.map(({ weight, indices }) =>
    indices.reduce((mass, index) => mass * (counts[index] / (correct ? proposal[index] : 1)), weight),
  )
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

export function drawPoolSubset(
  random: RandomSource,
  rows: readonly WeightedSubset[],
  proposal: readonly number[],
  poolSize: number,
  correct: boolean,
): number {
  for (let attempt = 0; attempt < 1_024; attempt += 1) {
    const counts = Array.from(proposal, () => 0)

    for (let draw = 0; draw < poolSize; draw += 1) {
      counts[weightedChoice(random, proposal)] += 1
    }

    const weights = poolWeights(rows, counts, proposal, correct)

    if (sum(weights) > 0) {
      return weightedChoice(random, weights)
    }
  }

  throw new Error('No full-rank pool in the fixture redraw budget.')
}

/** Average the conditional subset laws over all multinomial count vectors. */
export function enumeratePoolLaw(
  rows: readonly WeightedSubset[],
  proposal: readonly number[],
  poolSize: number,
): PoolLaw {
  const counts = Array.from(proposal, () => 0)
  const corrected = rows.map(() => 0)
  const uncorrected = rows.map(() => 0)
  const normalizer = rows.reduce((total, row) => total + row.weight, 0)
  const subsetSize = rows[0].indices.length
  const fallingFactorial = Number(binomialCoefficient(poolSize, subsetSize) * factorial(subsetSize))

  let rejected = 0
  let accepted = 0
  let meanNormalizer = 0
  let relativeVariance = 0

  function addPool(probability: number): void {
    const correctedWeights = poolWeights(rows, counts, proposal, true)
    const correctedTotal = sum(correctedWeights)
    const estimatedNormalizer = correctedTotal / fallingFactorial

    meanNormalizer += probability * estimatedNormalizer
    relativeVariance += probability * (estimatedNormalizer / normalizer - 1) ** 2

    if (correctedTotal === 0) {
      rejected += probability
      return
    }

    accepted += probability
    const uncorrectedWeights = poolWeights(rows, counts, proposal, false)
    const uncorrectedTotal = sum(uncorrectedWeights)

    for (let index = 0; index < rows.length; index += 1) {
      corrected[index] += probability * (correctedWeights[index] / correctedTotal)
      uncorrected[index] += probability * (uncorrectedWeights[index] / uncorrectedTotal)
    }
  }

  function visit(index: number, remaining: number, probability: number): void {
    if (index === counts.length - 1) {
      counts[index] = remaining
      addPool(probability * proposal[index] ** remaining)
      return
    }

    for (let count = 0; count <= remaining; count += 1) {
      counts[index] = count
      const ways = Number(binomialCoefficient(remaining, count))

      visit(index + 1, remaining - count, probability * ways * proposal[index] ** count)
    }
  }

  visit(0, poolSize, 1)
  return {
    target: rows.map(({ weight }) => weight / normalizer),
    corrected: corrected.map((mass) => mass / accepted),
    uncorrected: uncorrected.map((mass) => mass / accepted),
    rankFailure: rejected,
    meanNormalizer,
    relativeVariance,
  }
}

/** The paper's Eq. 14, computed independently of the multinomial enumeration. */
export function relativeVarianceFromOverlap(
  rows: readonly WeightedSubset[],
  probabilities: readonly number[],
  proposal: readonly number[],
  poolSize: number,
): number {
  const subsetSize = rows[0].indices.length
  const overlap = hypergeometricDistribution({
    populationSize: poolSize,
    successCount: subsetSize,
    sampleSize: subsetSize,
  })

  let result = 0

  for (let size = 1; size <= subsetSize; size += 1) {
    const orderings = Number(factorial(size))
    const orderedChoices = orderings * Number(binomialCoefficient(subsetSize, size))

    let secondMoment = 0

    for (const items of combinations(proposal.length, size)) {
      const proposalMass = items.reduce((mass, item) => mass * proposal[item], 1)

      let inclusion = 0

      for (const [index, row] of rows.entries()) {
        if (items.every((item) => row.indices.includes(item))) {
          inclusion += probabilities[index]
        }
      }

      // There are size! ordered tuples for each distinct set of items.
      secondMoment += (orderings * inclusion ** 2) / (orderedChoices ** 2 * proposalMass)
    }

    result += overlap.probability(size) * (secondMoment - 1)
  }

  return result
}

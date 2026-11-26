import { type PrefixFixture, sequenceKey } from './fixtures'

export interface Fraction {
  readonly numerator: bigint
  readonly denominator: bigint
}

type Correction = 'residual' | 'target'

interface WeightedSequence {
  readonly tokens: readonly number[]
  readonly probability: Fraction
}

interface RoundTransition {
  readonly proposedTokens: readonly number[]
  readonly acceptedCount: number
  readonly targetToken?: number
  readonly committedTokens: readonly number[]
  readonly probability: Fraction
}

const ZERO: Fraction = { numerator: 0n, denominator: 1n }
const ONE: Fraction = { numerator: 1n, denominator: 1n }

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) {
    const remainder = a % b

    a = b
    b = remainder
  }

  return a
}

function fraction(numerator: bigint, denominator: bigint): Fraction {
  const divisor = gcd(numerator, denominator)

  return { numerator: numerator / divisor, denominator: denominator / divisor }
}

function multiply(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.numerator, left.denominator * right.denominator)
}

function add(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator,
  )
}

function weightsTotal(weights: readonly bigint[]): bigint {
  return weights.reduce((total, weight) => total + weight, 0n)
}

function* weightedTokens(
  vocabulary: readonly number[],
  weights: readonly bigint[],
  denominator: bigint,
): Iterable<readonly [number, Fraction]> {
  for (const [index, token] of vocabulary.entries()) {
    if (weights[index] > 0n) {
      yield [token, fraction(weights[index], denominator)]
    }
  }
}

function* proposalLaw(model: PrefixFixture, prefix: readonly number[], count: number): Iterable<WeightedSequence> {
  if (count === 0) {
    yield { tokens: [], probability: ONE }
    return
  }

  for (const [token, probability] of weightedTokens(model.vocabulary, model.weights(prefix).draft, model.denominator)) {
    for (const suffix of proposalLaw(model, [...prefix, token], count - 1)) {
      yield { tokens: [token, ...suffix.tokens], probability: multiply(probability, suffix.probability) }
    }
  }
}

export function* exactRoundTransitions(
  model: PrefixFixture,
  prefix: readonly number[],
  draftLength: number,
  correction: Correction,
): Iterable<RoundTransition> {
  const remaining = model.continuationLimit - prefix.length
  const proposalCount = Math.min(remaining, draftLength)

  for (const proposal of proposalLaw(model, prefix, proposalCount)) {
    let reached = proposal.probability

    for (const [acceptedCount, proposed] of proposal.tokens.entries()) {
      const accepted = proposal.tokens.slice(0, acceptedCount)
      const weights = model.weights([...prefix, ...accepted])
      const proposedIndex = model.vocabulary.indexOf(proposed)
      const targetWeight = weights.target[proposedIndex]
      const draftWeight = weights.draft[proposedIndex]

      if (targetWeight >= draftWeight) {
        continue
      }

      const rejection = multiply(reached, fraction(draftWeight - targetWeight, draftWeight))
      const correctionWeights =
        correction === 'target'
          ? weights.target
          : weights.target.map((target, index) => (target > weights.draft[index] ? target - weights.draft[index] : 0n))

      for (const [token, probability] of weightedTokens(
        model.vocabulary,
        correctionWeights,
        weightsTotal(correctionWeights),
      )) {
        yield {
          proposedTokens: proposal.tokens,
          acceptedCount,
          targetToken: token,
          committedTokens: [...accepted, token],
          probability: multiply(rejection, probability),
        }
      }

      reached = multiply(reached, fraction(targetWeight, draftWeight))

      if (reached.numerator === 0n) {
        break
      }
    }

    if (reached.numerator === 0n) {
      continue
    }

    if (proposalCount === remaining) {
      yield {
        proposedTokens: proposal.tokens,
        acceptedCount: proposalCount,
        committedTokens: proposal.tokens,
        probability: reached,
      }
      continue
    }

    const target = model.weights([...prefix, ...proposal.tokens]).target

    for (const [token, probability] of weightedTokens(model.vocabulary, target, model.denominator)) {
      yield {
        proposedTokens: proposal.tokens,
        acceptedCount: proposalCount,
        targetToken: token,
        committedTokens: [...proposal.tokens, token],
        probability: multiply(reached, probability),
      }
    }
  }
}

export function targetSequenceLaw(model: PrefixFixture): ReadonlyMap<string, Fraction> {
  const result = new Map<string, Fraction>()

  function visit(prefix: readonly number[], probability: Fraction): void {
    if (prefix.length === model.continuationLimit) {
      result.set(sequenceKey(prefix), probability)
      return
    }

    for (const [token, mass] of weightedTokens(model.vocabulary, model.weights(prefix).target, model.denominator)) {
      visit([...prefix, token], multiply(probability, mass))
    }
  }

  visit([], ONE)
  return result
}

export function enumerateSpeculativeLaw(
  model: PrefixFixture,
  draftLength: number,
  correction: Correction,
): ReadonlyMap<string, Fraction> {
  const result = new Map<string, Fraction>()

  function visit(prefix: readonly number[], probability: Fraction): void {
    if (prefix.length === model.continuationLimit) {
      const key = sequenceKey(prefix)

      result.set(key, add(result.get(key) ?? ZERO, probability))
      return
    }

    for (const transition of exactRoundTransitions(model, prefix, draftLength, correction)) {
      visit([...prefix, ...transition.committedTokens], multiply(probability, transition.probability))
    }
  }

  visit([], ONE)
  return result
}

export function toNumber(value: Fraction): number {
  return Number(value.numerator) / Number(value.denominator)
}

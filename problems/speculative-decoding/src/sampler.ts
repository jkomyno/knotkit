import type { RandomSource } from 'knotkit/prng'
import { SpeculativeDecodingInvalidInputError } from './errors'
import { probabilityRow, tokenDistribution } from './injectables'
import type { TokenDistribution } from './injection'

/** Return a probability row in vocabulary order for the given token prefix. */
export type ProbabilityRows = (prefix: readonly number[]) => readonly number[]

export interface TargetSamplingOptions {
  /** Distinct nonnegative safe integer token IDs, in the order supplied to the row providers. */
  readonly vocabulary: readonly number[]
  /** Optional prompt using IDs from the shared vocabulary. Its tokens are excluded from the output. */
  readonly prefix?: readonly number[]
  /** Rows must be synchronous and depend only on their prefix. */
  readonly target: ProbabilityRows
  /** Number of continuation tokens, including zero. */
  readonly continuationLimit: number
  /** Source of finite draws in `[0, 1)`. */
  readonly random: RandomSource
}

export interface SpeculativeSamplingOptions extends TargetSamplingOptions {
  readonly draft: ProbabilityRows
  /** Maximum number of draft proposals per round, a positive safe integer. */
  readonly draftLength: number
}

export interface SpeculativeRound {
  readonly proposedTokens: readonly number[]
  readonly acceptedCount: number
  /** The correction on rejection or bonus after full acceptance, when the budget allows it. */
  readonly targetToken?: number
}

export interface SpeculativeSample {
  readonly tokens: readonly number[]
  readonly rounds: readonly SpeculativeRound[]
}

function prepare(options: TargetSamplingOptions) {
  if (
    options === null ||
    options === undefined ||
    !Number.isSafeInteger(options.continuationLimit) ||
    options.continuationLimit < 0 ||
    typeof options.target !== 'function' ||
    typeof options.random !== 'function'
  ) {
    throw new SpeculativeDecodingInvalidInputError(
      'INVALID_OPTIONS',
      'sampling requires a nonnegative safe integer continuation limit, target rows, and a random source',
    )
  }

  const { prefix = [], random, vocabulary } = options

  if (!Array.isArray(vocabulary) || vocabulary.length === 0) {
    throw new SpeculativeDecodingInvalidInputError('INVALID_TOKEN_ID', 'the vocabulary must be a nonempty array')
  }

  const tokens = Array.from(vocabulary)
  const tokenIds = new Set(tokens)

  if (tokenIds.size !== tokens.length || tokens.some((token) => !Number.isSafeInteger(token) || token < 0)) {
    throw new SpeculativeDecodingInvalidInputError(
      'INVALID_TOKEN_ID',
      'the vocabulary must contain distinct nonnegative safe integer token IDs',
    )
  }

  if (!Array.isArray(prefix) || Array.from(prefix).some((token) => !tokenIds.has(token))) {
    throw new SpeculativeDecodingInvalidInputError('INVALID_TOKEN_ID', 'the prefix must contain only vocabulary IDs')
  }

  const indices = tokens.map((_, index) => index)

  return {
    prefix: prefix.slice(),
    vocabulary: tokens,
    row: (probabilities: readonly number[]): TokenDistribution => tokenDistribution(indices, probabilities),
    probabilities: (probabilities: readonly number[]): readonly number[] =>
      probabilityRow(tokens.length, probabilities),
    draw: (): number => {
      const value = random()

      if (!Number.isFinite(value) || value < 0 || value >= 1) {
        throw new SpeculativeDecodingInvalidInputError(
          'INVALID_SOURCE_VALUE',
          'random source must return a finite number in [0, 1)',
        )
      }

      return value
    },
  }
}

function normalizedResidual(target: readonly number[], draft: readonly number[]): number[] {
  const weights = target.map((probability, index) => Math.max(0, probability - draft[index]))

  let total = 0
  let roundingError = 0

  for (const weight of weights) {
    const adjusted = weight - roundingError
    const nextTotal = total + adjusted

    roundingError = nextTotal - total - adjusted
    total = nextTotal
  }

  if (total <= 0) {
    throw new SpeculativeDecodingInvalidInputError('INVALID_RESIDUAL', 'rejection requires positive residual mass')
  }

  return weights.map((weight) => weight / total)
}

/**
 * Draw a fixed-length continuation from the target at each committed prefix.
 * Callback prefixes are copies. Each vocabulary row takes linear work to validate and prepare,
 * and each token consumes two source draws.
 *
 * @throws {SpeculativeDecodingInvalidInputError} With `INVALID_OPTIONS`, `INVALID_TOKEN_ID`,
 * `INVALID_PROBABILITY_ROW`, or `INVALID_SOURCE_VALUE` for a violated input contract.
 */
export function sampleTarget(options: TargetSamplingOptions): readonly number[] {
  const { prefix, vocabulary, row, draw } = prepare(options)
  const { continuationLimit, target } = options
  const tokens: number[] = []

  for (let position = 0; position < continuationLimit; position += 1) {
    const index = row(target(prefix.slice())).draw(draw)
    const token = vocabulary[index]

    tokens.push(token)
    prefix.push(token)
  }

  return tokens
}

/**
 * Draw draft proposals, verify them in order, and commit accepted proposals plus any correction or bonus.
 * Each proposal and each correction or bonus consumes two source draws. Each reached verification consumes one.
 * Callback prefixes are copies. Per round, vocabulary work is linear in the number of rows used times the vocabulary
 * size, and draft probability storage is linear in the proposals times the vocabulary size.
 *
 * @throws {SpeculativeDecodingInvalidInputError} With `INVALID_OPTIONS`, `INVALID_TOKEN_ID`,
 * `INVALID_PROBABILITY_ROW`, or `INVALID_SOURCE_VALUE` for a violated input contract, and
 * `INVALID_RESIDUAL` if a reached rejection has no positive residual mass.
 */
export function sampleSpeculative(options: SpeculativeSamplingOptions): SpeculativeSample {
  const { prefix, vocabulary, row, probabilities: checkedRow, draw } = prepare(options)
  const { continuationLimit, draft, draftLength, target } = options

  if (!Number.isSafeInteger(draftLength) || draftLength <= 0 || typeof draft !== 'function') {
    throw new SpeculativeDecodingInvalidInputError(
      'INVALID_OPTIONS',
      'speculation requires a positive safe integer draft length and draft rows',
    )
  }

  const tokens: number[] = []
  const rounds: SpeculativeRound[] = []
  const commit = (token: number): void => {
    tokens.push(token)
    prefix.push(token)
  }

  while (tokens.length < continuationLimit) {
    const draftPrefix = prefix.slice()
    const proposalCount = Math.min(draftLength, continuationLimit - tokens.length)
    const proposals: { readonly index: number; readonly probabilities: readonly number[] }[] = []

    for (let position = 0; position < proposalCount; position += 1) {
      const { draw: drawProposal, probabilities } = row(draft(draftPrefix.slice()))
      const index = drawProposal(draw)

      proposals.push({ index, probabilities })
      draftPrefix.push(vocabulary[index])
    }

    let acceptedCount = 0
    let targetIndex: number | undefined

    for (const { index, probabilities: draftProbabilities } of proposals) {
      const targetProbabilities = checkedRow(target(prefix.slice()))
      const acceptance = Math.min(1, targetProbabilities[index] / draftProbabilities[index])

      if (draw() < acceptance) {
        commit(vocabulary[index])
        acceptedCount += 1
      } else {
        targetIndex = row(normalizedResidual(targetProbabilities, draftProbabilities)).draw(draw)
        break
      }
    }

    if (acceptedCount === proposalCount && tokens.length < continuationLimit) {
      targetIndex = row(target(prefix.slice())).draw(draw)
    }

    const proposedTokens = proposals.map(({ index }) => vocabulary[index])

    if (targetIndex === undefined) {
      rounds.push({ proposedTokens, acceptedCount })
    } else {
      const targetToken = vocabulary[targetIndex]

      commit(targetToken)
      rounds.push({ proposedTokens, acceptedCount, targetToken })
    }
  }

  return { tokens, rounds }
}

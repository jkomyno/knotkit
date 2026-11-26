import { safeString } from 'knotkit/errors'
import { HypothesisTestInvalidInputError } from '../errors'
import type { HypothesisTestMethodOption } from '../hypothesis-test-result'

export interface Ranking {
  /** Average rank, starting at one, of each value in input order. */
  readonly ranks: Float64Array
  /** The sum of `t³ - t` over every group of `t` tied values. */
  readonly tieTerm: number
}

/** Rank values from smallest to largest, giving tied values the average of the ranks they span. */
export function averageRanks(values: ArrayLike<number>): Ranking {
  const length = values.length
  const order = new Uint32Array(length)

  for (let i = 0; i < length; i += 1) {
    order[i] = i
  }

  order.sort((a, b) => values[a] - values[b])

  const ranks = new Float64Array(length)

  let tieTerm = 0
  let start = 0

  while (start < length) {
    let end = start + 1

    while (end < length && values[order[end]] === values[order[start]]) {
      end += 1
    }

    const rank = (start + end + 1) / 2

    for (let i = start; i < end; i += 1) {
      ranks[order[i]] = rank
    }

    const size = end - start

    tieTerm += size ** 3 - size
    start = end
  }

  return { ranks, tieTerm }
}

export function normalizeMethod(method: HypothesisTestMethodOption | undefined): HypothesisTestMethodOption {
  if (method === undefined) {
    return 'auto'
  }

  if (method !== 'auto' && method !== 'exact' && method !== 'asymptotic') {
    throw new HypothesisTestInvalidInputError('INVALID_OPTION', `unknown method: ${safeString(method)}`)
  }

  return method
}

export function normalizeContinuityCorrection(value: boolean | undefined, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback
  }

  if (typeof value !== 'boolean') {
    throw new HypothesisTestInvalidInputError(
      'INVALID_OPTION',
      `continuityCorrection must be a boolean, received ${safeString(value)}`,
    )
  }

  return value
}

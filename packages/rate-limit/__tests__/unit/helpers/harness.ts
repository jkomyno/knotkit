import { expect } from 'bun:test'
import type { RateLimitDecision, RateLimitInvalidInputErrorCode } from '../../../src'

export function invalidInput(code: RateLimitInvalidInputErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/rate-limit', _tag: 'InvalidInputError', code })
}

export const ONE_DAY = 86_400_000

export function retryAfterOf(decision: RateLimitDecision): number {
  if (decision.outcome !== 'denied') {
    return Number.NaN
  }

  return decision.retryAfter
}

export const INVALID_WEIGHTS: readonly number[] = [0, -1, 1.5, Number.NaN, 2 ** 53]

export { captureError } from 'knotkit/testing'

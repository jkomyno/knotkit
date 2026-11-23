import { expect } from 'vitest'
import type { RateLimitInvalidInputErrorCode } from '../../../src'

/** The shape every invalid-input failure of this package reports. */
export function invalidInput(code: RateLimitInvalidInputErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/rate-limit', _tag: 'InvalidInputError', code })
}

export { captureError } from 'knotkit/testing'

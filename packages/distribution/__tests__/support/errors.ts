import { expect } from 'bun:test'
import type { DistributionInvalidInputErrorCode } from '../../src/errors'

export function invalidInput(code: DistributionInvalidInputErrorCode): unknown {
  return expect.objectContaining({ moduleName: 'knotkit/distribution', _tag: 'InvalidInputError', code })
}

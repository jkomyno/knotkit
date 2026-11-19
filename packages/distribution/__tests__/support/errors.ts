import type { DistributionInvalidInputErrorCode } from '../../src/errors'

export function invalidInput(code: DistributionInvalidInputErrorCode): unknown {
  return expect.objectContaining({ packageName: '@knotkit/distribution', _tag: 'InvalidInputError', code })
}

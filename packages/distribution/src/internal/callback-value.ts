import { safeString } from '@knotkit/errors'
import { DistributionInvalidInputError } from '../errors'
import { isProbability } from '../probability'

export function callbackValue(name: string, value: number, valid: boolean): number {
  if (!valid) {
    throw new DistributionInvalidInputError(
      'INVALID_CALLBACK_VALUE',
      `${name} returned a value outside its range: ${safeString(value)}`,
    )
  }
  return value
}

export function callbackProbability(name: string, value: number): number {
  return callbackValue(name, value, isProbability(value))
}

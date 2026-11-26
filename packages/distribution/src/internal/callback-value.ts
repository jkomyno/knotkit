import { safeString } from 'knotkit/errors'
import { DistributionInvalidInputError } from '../errors'
import { isProbability } from '../probability'

export function callbackValue(
  kind: string,
  callback: string,
  argument: number,
  value: number,
  valid: boolean,
  expected: string,
): number {
  if (!valid) {
    throw new DistributionInvalidInputError(
      'INVALID_CALLBACK_VALUE',
      `${kind}: the ${callback} callback must return ${expected}, received ${safeString(value)} at ${safeString(argument)}`,
    )
  }

  return value
}

export function callbackProbability(kind: string, callback: string, argument: number, value: number): number {
  return callbackValue(kind, callback, argument, value, isProbability(value), 'a probability in [0, 1]')
}

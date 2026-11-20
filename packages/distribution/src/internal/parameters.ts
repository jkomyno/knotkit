import { safeString } from 'knotkit/errors'
import { DistributionInvalidInputError } from '../errors'

export function assertParameter(factory: string, name: string, value: unknown, valid: boolean, expected: string): void {
  if (!valid) {
    throw new DistributionInvalidInputError(
      'INVALID_PARAMETER',
      `${factory}: ${name} must be ${expected}, received ${safeString(value)}`,
    )
  }
}

export function assertFiniteRange(factory: string, name: string, value: number, min: number, max: number): void {
  assertParameter(
    factory,
    name,
    value,
    Number.isFinite(value) && value >= min && value <= max,
    `a finite number in [${min}, ${max}]`,
  )
}

export function assertIntegerRange(factory: string, name: string, value: number, min: number, max: number): void {
  assertParameter(
    factory,
    name,
    value,
    Number.isSafeInteger(value) && value >= min && value <= max,
    `an integer in [${min}, ${max}]`,
  )
}

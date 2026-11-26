import { safeString } from 'knotkit/errors'
import { DistributionInvalidInputError } from '../errors'

/** A dense numeric array or typed array of observations. */
export type NumericSample = ArrayLike<number>

/** Reject an empty, too-short, or non-finite sample with `INVALID_SAMPLE`. */
export function assertSample(operation: string, name: string, values: NumericSample, minimumLength: number): void {
  if (!Number.isSafeInteger(values.length) || values.length < minimumLength) {
    throw new DistributionInvalidInputError(
      'INVALID_SAMPLE',
      `${operation}: ${name} must hold at least ${minimumLength} value${minimumLength === 1 ? '' : 's'}, received ${safeString(values.length)}`,
    )
  }

  for (let index = 0; index < values.length; index += 1) {
    if (!Number.isFinite(values[index])) {
      throw new DistributionInvalidInputError(
        'INVALID_SAMPLE',
        `${operation}: ${name}[${index}] must be a finite number, received ${safeString(values[index])}`,
      )
    }
  }
}

/** Reject paired samples of different lengths with `INVALID_SAMPLE`, then validate both. */
export function assertPairedSamples(
  operation: string,
  first: NumericSample,
  second: NumericSample,
  minimumLength: number,
): void {
  if (first.length !== second.length) {
    throw new DistributionInvalidInputError(
      'INVALID_SAMPLE',
      `${operation}: samples must have equal lengths, received ${safeString(first.length)} and ${safeString(second.length)}`,
    )
  }

  assertSample(operation, 'first', first, minimumLength)
  assertSample(operation, 'second', second, minimumLength)
}

/** Resolve a degrees-of-freedom correction and require more observations than it. */
export function resolveCorrection(operation: string, correction: number | undefined, length: number): number {
  const resolved = correction ?? 1

  if (!Number.isSafeInteger(resolved) || resolved < 0) {
    throw new DistributionInvalidInputError(
      'INVALID_PARAMETER',
      `${operation}: degreesOfFreedomCorrection must be a nonnegative integer, received ${safeString(resolved)}`,
    )
  }

  if (length <= resolved) {
    throw new DistributionInvalidInputError(
      'INVALID_SAMPLE',
      `${operation}: sample length must exceed degreesOfFreedomCorrection ${resolved}, received ${length}`,
    )
  }

  return resolved
}

/** Reject a probability outside [0, 1] with `INVALID_PROBABILITY`. */
export function assertProbabilityArgument(operation: string, probability: number): void {
  if (!(probability >= 0 && probability <= 1)) {
    throw new DistributionInvalidInputError(
      'INVALID_PROBABILITY',
      `${operation}: probability must be in [0, 1], received ${safeString(probability)}`,
    )
  }
}

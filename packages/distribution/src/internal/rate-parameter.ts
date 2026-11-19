import { assertFiniteRange } from './validation'

// The lower bound keeps even the widest supported gamma quantile within binary64.
export const MIN_RATE = 1e-300
export const MAX_RATE = 1e5

export function assertRate(rate: number): void {
  assertFiniteRange('rate', rate, MIN_RATE, MAX_RATE)
}

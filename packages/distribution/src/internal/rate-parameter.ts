import { assertFiniteRange } from './parameters'

// The lower bound keeps even the widest supported gamma quantile within binary64.
export const MIN_RATE = 1e-300
export const MAX_RATE = 1e5

export function assertRate(factory: string, rate: number): void {
  assertFiniteRange(factory, 'rate', rate, MIN_RATE, MAX_RATE)
}

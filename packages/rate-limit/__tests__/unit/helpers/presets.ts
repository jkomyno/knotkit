import {
  __RATE_LIMITER_LAYOUTS,
  type RateLimiterKind,
  type RateLimiterParametersByKind,
  type RateMeter,
} from '../../../src'

export interface MeterShape {
  readonly capacity: number
  readonly windowDuration: number
  readonly refillAmount?: number
}

export function buildMeter<K extends RateLimiterKind>(kind: K, shape: MeterShape, clock: () => number): RateMeter {
  const { capacity, windowDuration, refillAmount = capacity } = shape
  const parameters: RateLimiterParametersByKind = {
    'fixed-window': { capacity, windowDuration, clock },
    'sliding-window-log': { capacity, windowDuration, clock },
    'sliding-window-counter': { capacity, windowDuration, clock },
    'token-bucket': { capacity, windowDuration, refillAmount, clock },
  }

  return __RATE_LIMITER_LAYOUTS[kind](parameters[kind])
}

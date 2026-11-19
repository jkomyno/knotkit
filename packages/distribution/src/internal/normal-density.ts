import { LOG_SQRT_TWO_PI } from './special/loader'

export function standardNormalLogDensity(x: number): number {
  return -(0.5 * x) * x - LOG_SQRT_TWO_PI
}

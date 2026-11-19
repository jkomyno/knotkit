const HALF_LOG_TWO_PI = 0.9189385332046727

/** Log density of a standard normal at a standardized argument. */
export function standardNormalLogDensity(x: number): number {
  return -(0.5 * x) * x - HALF_LOG_TWO_PI
}

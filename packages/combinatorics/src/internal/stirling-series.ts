/** ln √(2π), correctly rounded; `Math.log(2 * Math.PI) / 2` is one ULP low. */
export const HALF_LOG_TWO_PI = 0.9189385332046728

/** Smallest argument at which the first omitted series term is less than 1.5e-16 in magnitude. */
export const STIRLING_SERIES_MIN_ARGUMENT = 9

// Bernoulli coefficients B_(2j) / (2j * (2j - 1)), highest degree first.
// https://dlmf.nist.gov/5.11.E1
const STIRLING_COEFFICIENTS = [1 / 156, -691 / 360360, 1 / 1188, -1 / 1680, 1 / 1260, -1 / 360, 1 / 12]

export function stirlingCorrection(n: number): number {
  const inverseSquared = 1 / (n * n)

  let correction = 0

  for (const coefficient of STIRLING_COEFFICIENTS) {
    correction = correction * inverseSquared + coefficient
  }

  return correction / n
}

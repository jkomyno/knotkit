/** The constant term in the logarithmic Stirling expansion. */
export const HALF_LOG_TWO_PI: number = Math.log(2 * Math.PI) / 2

// Bernoulli coefficients B_(2j) / (2j * (2j - 1)), highest degree first.
// https://dlmf.nist.gov/5.11.E1
const STIRLING_COEFFICIENTS = [1 / 156, -691 / 360360, 1 / 1188, -1 / 1680, 1 / 1260, -1 / 360, 1 / 12]

/** Log-factorial correction for n >= 9. The first omitted term is less than 1.5e-16 in magnitude. */
export function stirlingCorrection(n: number): number {
  const inverseSquared = 1 / (n * n)
  let correction = 0
  for (const coefficient of STIRLING_COEFFICIENTS) {
    correction = correction * inverseSquared + coefficient
  }
  return correction / n
}

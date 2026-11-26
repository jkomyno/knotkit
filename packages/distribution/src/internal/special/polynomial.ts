/** Evaluate a polynomial with coefficients in ascending degree order using Horner's method. */
export function polynomial(coefficients: readonly number[], x: number): number {
  let value = coefficients[coefficients.length - 1]

  for (let i = coefficients.length - 2; i >= 0; i -= 1) {
    value = coefficients[i] + x * value
  }

  return value
}

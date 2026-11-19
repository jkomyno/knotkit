/** Absolute log error for tiny tails and relative error elsewhere. */
export function tailError(actual: number, expected: number): number {
  if (actual === expected) {
    return 0
  }
  return expected < 1e-100 ? Math.abs(Math.log(actual) - Math.log(expected)) : Math.abs(actual / expected - 1)
}

/** Mass or density error as a multiple of its region's tolerance. */
export function scaledLogMassError(actual: number, expected: number): number {
  if (actual === expected) {
    return 0
  }
  const difference = actual - expected
  return expected < Math.log(1e-100) ? Math.abs(difference) / 1e-12 : Math.abs(Math.expm1(difference)) / 1e-13
}

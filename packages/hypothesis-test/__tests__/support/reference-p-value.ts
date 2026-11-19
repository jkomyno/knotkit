/** Relative error in the bulk and absolute logarithmic error for a tiny tail. */
export function referencePValueError(actual: number, reference: string): number {
  const expected = Number(reference)
  if (actual === expected) {
    return 0
  }
  return expected < 1e-100 ? Math.abs(Math.log(actual) - Math.log(expected)) : Math.abs(actual / expected - 1)
}

/** Absolute error in a tiny exact Kolmogorov tail and relative error otherwise. */
export function kolmogorovPValueTolerance(expected: number, exact: boolean): number {
  return exact && expected < 1e-5 ? 1e-15 : expected * 1e-10
}

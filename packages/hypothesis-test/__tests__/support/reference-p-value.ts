/** Relative error in the bulk and absolute logarithmic error for a tiny tail. */
export function referencePValueError(actual: number, reference: string): number {
  const expected = Number(reference)
  if (actual === expected) {
    return 0
  }
  return expected < 1e-100 ? Math.abs(Math.log(actual) - Math.log(expected)) : Math.abs(actual / expected - 1)
}

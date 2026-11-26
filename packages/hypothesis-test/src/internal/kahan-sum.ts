export interface KahanSum {
  readonly add: (value: number) => void
  readonly total: () => number
}

/** Kahan (1965), https://doi.org/10.1145/363707.363723 */
export function kahanSum(): KahanSum {
  let sum = 0
  let correction = 0
  return {
    add: (value) => {
      const term = value - correction
      const next = sum + term

      correction = next - sum - term
      sum = next
    },
    total: () => sum,
  }
}

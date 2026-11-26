/** Neumaier's improved Kahan–Babuška summation. https://doi.org/10.1002/zamm.19740540106 */
export function compensatedSum(): (value: number) => number {
  let sum = 0
  let correction = 0
  return (value) => {
    const next = sum + value

    correction += Math.abs(sum) >= Math.abs(value) ? sum - next + value : value - next + sum
    sum = next
    return sum + correction
  }
}

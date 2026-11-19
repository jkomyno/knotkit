import { assertCount, assertSupportedCount } from './validation'

type Multiplier = (items: number, groups: number) => number

/** Fill the triangle's first `width + 1` columns in place, from right to left in each row. */
export function stirlingRow(n: number, width: number, multiplier: Multiplier): bigint[] {
  const row = Array<bigint>(width + 1).fill(0n)
  row[0] = 1n
  for (let items = 1; items <= n; items += 1) {
    for (let groups = Math.min(items, width); groups >= 1; groups -= 1) {
      row[groups] = row[groups - 1] + BigInt(multiplier(items, groups)) * row[groups]
    }
    row[0] = 0n
  }
  return row
}

export function stirlingCount(n: number, k: number, multiplier: Multiplier): bigint {
  assertCount(n, 'n')
  assertCount(k, 'k')
  assertSupportedCount(n)
  if (k === n) {
    return 1n
  }
  if (k === 0 || k > n) {
    return 0n
  }
  return stirlingRow(n, k, multiplier)[k]
}

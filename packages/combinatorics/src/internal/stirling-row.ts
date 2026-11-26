import { assertBoundedCount, assertCount, assertSupportedCount } from './validation'

type ExistingGroupChoices = (items: number, groups: number) => number

function fillStirlingColumns(n: number, width: number, existingGroupChoices: ExistingGroupChoices): bigint[] {
  const row = Array<bigint>(width + 1).fill(0n)

  row[0] = 1n

  for (let items = 1; items <= n; items += 1) {
    for (let groups = Math.min(items, width); groups >= 1; groups -= 1) {
      row[groups] = row[groups - 1] + BigInt(existingGroupChoices(items, groups)) * row[groups]
    }

    row[0] = 0n
  }

  return row
}

export function stirlingTriangleRow(n: number, existingGroupChoices: ExistingGroupChoices): bigint[] {
  assertBoundedCount(n)
  return fillStirlingColumns(n, n, existingGroupChoices)
}

export function stirlingCount(n: number, k: number, existingGroupChoices: ExistingGroupChoices): bigint {
  assertCount(n, 'n')
  assertCount(k, 'k')
  assertSupportedCount(n)

  if (k === n) {
    return 1n
  }

  if (k > n) {
    return 0n
  }

  return fillStirlingColumns(n, k, existingGroupChoices)[k]
}

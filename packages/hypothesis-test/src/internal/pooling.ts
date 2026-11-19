export interface CountCategory {
  readonly observed: number
  readonly expected: number
}

function merge(first: CountCategory, second: CountCategory): CountCategory {
  return {
    observed: first.observed + second.observed,
    expected: first.expected + second.expected,
  }
}

/** Pool low expected counts from each tail, then merge remaining low interior counts toward higher indices. */
export function poolExpectedCounts(
  categories: readonly CountCategory[],
  minimumExpectedCount: number,
): readonly CountCategory[] {
  if (categories.length < 2 || minimumExpectedCount === 0) {
    return categories
  }
  const pooled = categories.slice()
  let left = 0
  let right = pooled.length - 1
  while (left < right && pooled[left].expected < minimumExpectedCount) {
    pooled[left + 1] = merge(pooled[left], pooled[left + 1])
    left += 1
  }
  while (left < right && pooled[right].expected < minimumExpectedCount) {
    pooled[right - 1] = merge(pooled[right - 1], pooled[right])
    right -= 1
  }

  const result: CountCategory[] = []
  let pending = pooled[left]
  for (let i = left + 1; i <= right; i += 1) {
    if (pending.expected < minimumExpectedCount) {
      pending = merge(pending, pooled[i])
    } else {
      result.push(pending)
      pending = pooled[i]
    }
  }
  result.push(pending)
  return result
}

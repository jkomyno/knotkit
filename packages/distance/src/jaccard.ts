/** Exact set cardinalities and the Jaccard similarity computed from them. */
export interface JaccardOverlap {
  readonly intersection: number
  readonly union: number
  readonly similarity: number
}

function overlap(first: ReadonlySet<unknown>, second: ReadonlySet<unknown>): readonly [number, number] {
  const [smaller, larger] = first.size <= second.size ? [first, second] : [second, first]

  let intersection = 0

  for (const item of smaller) {
    if (larger.has(item)) {
      intersection += 1
    }
  }

  return [intersection, first.size + second.size - intersection]
}

/**
 * Count the intersection and union and compute their ratio. Two empty sets have similarity one.
 * Uses O(min(a.size, b.size)) membership checks and O(1) space.
 */
export function jaccardOverlap(first: ReadonlySet<unknown>, second: ReadonlySet<unknown>): JaccardOverlap {
  const [intersection, union] = overlap(first, second)

  return { intersection, union, similarity: union === 0 ? 1 : intersection / union }
}

/**
 * Exact intersection size divided by union size. Two empty sets have similarity one.
 * Uses O(min(a.size, b.size)) membership checks and O(1) space.
 */
export function jaccardSimilarity(first: ReadonlySet<unknown>, second: ReadonlySet<unknown>): number {
  return jaccardOverlap(first, second).similarity
}

/**
 * Exact fraction of the union that occurs in only one set. Two empty sets have distance zero.
 * Uses O(min(a.size, b.size)) membership checks and O(1) space.
 */
export function jaccardDistance(first: ReadonlySet<unknown>, second: ReadonlySet<unknown>): number {
  const [intersection, union] = overlap(first, second)

  return union === 0 ? 0 : (union - intersection) / union
}

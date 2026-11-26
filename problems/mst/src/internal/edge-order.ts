/**
 * The total order every comparison-model solver ranks edges by: weight, then
 * edge index, so no two edges tie and the minimum spanning forest is unique.
 * Every call counts as one weight comparison, which is the cost measure the
 * comparison-model bounds are stated in.
 */
export interface EdgeOrder {
  /** Whether edge `left` ranks strictly before edge `right`. */
  readonly before: (left: number, right: number) => boolean
  /** The heavier of two distinct edges, at the cost of one comparison. */
  readonly heavier: (left: number, right: number) => number
  /** Comparisons made so far. */
  readonly comparisons: () => number
}

export function edgeOrder(weights: Int32Array): EdgeOrder {
  let comparisons = 0

  const before = (left: number, right: number): boolean => {
    comparisons += 1
    const leftWeight = weights[left]
    const rightWeight = weights[right]

    return leftWeight < rightWeight || (leftWeight === rightWeight && left < right)
  }

  return {
    before,
    heavier: (left, right) => (before(left, right) ? right : left),
    comparisons: () => comparisons,
  }
}

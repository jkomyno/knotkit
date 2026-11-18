export interface ExactNeighbor {
  readonly id: number
  readonly squaredDistance: number
}

export function exactNeighbors(
  rows: readonly ArrayLike<number>[],
  query: ArrayLike<number>,
  k: number = rows.length,
): ExactNeighbor[] {
  return rows
    .map((row, id) => ({
      id,
      squaredDistance: Array.from(row).reduce((sum, value, axis) => sum + (value - query[axis]) ** 2, 0),
    }))
    .toSorted((a, b) => a.squaredDistance - b.squaredDistance || a.id - b.id)
    .slice(0, k)
}

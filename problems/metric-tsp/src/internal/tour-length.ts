/**
 * Sum the closed walk a tour describes, reading distances straight from the
 * instance's dense table.
 *
 * The caller has already checked that `tour` is a permutation. Solvers use this
 * after building a permutation themselves, so this module keeps the untrusted
 * path separate from the hot one: {@link tourLength} validates first, and an
 * algorithm that produced a permutation pays only the sum.
 */
export function cycleLength(distances: Float64Array, vertexCount: number, tour: readonly number[]): number {
  let total = 0

  for (let position = 0; position < tour.length; position += 1) {
    const from = tour[position]
    const to = tour[(position + 1) % tour.length]

    total += distances[from * vertexCount + to]
  }

  return total
}

import type { MetricTspInstance, TourResult } from 'src'

/**
 * Walks a tour's closed length straight from the instance's distance table.
 *
 * Shares the input with the package, never the code: it reimplements the
 * closed summation in four lines so a bug in `cycleLength` cannot cancel itself
 * out on both sides of a solver test. A bug in the table itself is the distance
 * suite's job, not this oracle's.
 */
export function walkLength(instance: MetricTspInstance, tour: readonly number[]): number {
  let total = 0

  for (let position = 0; position < tour.length; position += 1) {
    const from = tour[position]
    const to = tour[(position + 1) % tour.length]

    total += instance.distances[from * instance.vertexCount + to]
  }

  return total
}

/**
 * The shortest tour, by enumerating every permutation that starts at vertex 0.
 *
 * Fixing the start is enough because a cycle is symmetric: every tour visits
 * vertex 0 somewhere, and rotating it there does not change its length. Cost is
 * `(n - 1)!` walks, which is why this oracle is limited to the small generated
 * instances.
 */
export function bruteForceOptimal(instance: MetricTspInstance): TourResult {
  const vertexCount = instance.vertexCount
  const tour: number[] = [0]
  const used = new Uint8Array(vertexCount)
  let bestLength = Infinity
  let bestTour: readonly number[] = [0]

  used[0] = 1

  const visit = (): void => {
    if (tour.length === vertexCount) {
      const length = walkLength(instance, tour)

      if (length < bestLength) {
        bestLength = length
        bestTour = [...tour]
      }

      return
    }

    for (let vertex = 1; vertex < vertexCount; vertex += 1) {
      if (used[vertex] === 1) {
        continue
      }

      used[vertex] = 1
      tour.push(vertex)
      visit()
      tour.pop()
      used[vertex] = 0
    }
  }

  visit()

  return { tour: bestTour, length: bestLength }
}

/**
 * The weight of a minimum spanning tree, by Kruskal over the distance table.
 *
 * A packed row per vertex and a union-find forest, both local to this file: the
 * point is a second implementation of the bound, not a second call into
 * `mstWalk`.
 */
export function minimumSpanningTreeWeight(instance: MetricTspInstance): number {
  const vertexCount = instance.vertexCount
  const edges: Array<readonly [number, number, number]> = []

  for (let from = 0; from < vertexCount; from += 1) {
    for (let to = from + 1; to < vertexCount; to += 1) {
      edges.push([instance.distances[from * vertexCount + to], from, to])
    }
  }

  edges.sort((left, right) => left[0] - right[0])

  const parents = Int32Array.from({ length: vertexCount }, (_unused, vertex) => vertex)

  const find = (vertex: number): number => {
    let root = vertex

    while (parents[root] !== root) {
      root = parents[root]
    }

    return root
  }

  let weight = 0
  let taken = 0

  for (const [edgeWeight, from, to] of edges) {
    const rootFrom = find(from)
    const rootTo = find(to)

    if (rootFrom === rootTo) {
      continue
    }

    parents[rootFrom] = rootTo
    weight += edgeWeight
    taken += 1

    if (taken === vertexCount - 1) {
      break
    }
  }

  return weight
}

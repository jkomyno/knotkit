import type { MetricTspInstance, TourResult } from 'src'

/**
 * Walks a tour's closed length through the instance's public `distance` read.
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

    total += instance.distance(from, to)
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
      edges.push([instance.distance(from, to), from, to])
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

/**
 * An insertion tour, built the slow and obvious way from a given start.
 *
 * Shares only the tie rules with the package, never the code: the nearest
 * neighbor of `start` is the lowest-id vertex at the least distance, each step
 * recomputes every outside vertex's distance to the circuit from scratch and
 * keeps the lowest id among equal candidates, and the insertion goes after the
 * earliest circuit edge with the least added length. That is `O(n³)` reads, so
 * it stays on small generated instances and the smaller fixtures.
 */
export function referenceInsertion(
  instance: MetricTspInstance,
  start: number,
  rule: 'closest' | 'farthest',
): readonly number[] {
  const vertexCount = instance.vertexCount

  if (vertexCount === 1) {
    return [0]
  }

  let second = -1

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (vertex !== start && (second === -1 || instance.distance(start, vertex) < instance.distance(start, second))) {
      second = vertex
    }
  }

  const tour = [start, second]

  while (tour.length < vertexCount) {
    let selected = -1
    let selectedDistance = 0

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      if (tour.includes(vertex)) {
        continue
      }

      const toCircuit = Math.min(...tour.map((member) => instance.distance(vertex, member)))
      const wins = rule === 'closest' ? toCircuit < selectedDistance : toCircuit > selectedDistance

      if (selected === -1 || wins) {
        selected = vertex
        selectedDistance = toCircuit
      }
    }

    let position = -1
    let increase = Infinity

    for (let index = 0; index < tour.length; index += 1) {
      const from = tour[index]
      const to = tour[(index + 1) % tour.length]
      const added = instance.distance(from, selected) + instance.distance(selected, to) - instance.distance(from, to)

      if (added < increase) {
        increase = added
        position = index + 1
      }
    }

    tour.splice(position, 0, selected)
  }

  return tour
}

/**
 * Whether the instance's stored distances satisfy the triangle inequality,
 * `d(a, c) <= d(a, b) + d(b, c)` for every triple.
 *
 * Rounding each edge on its own can break it even for points in the plane, and
 * the MST walk's factor-two bound holds only where it holds. `O(n³)` reads.
 */
export function satisfiesTriangleInequality(instance: MetricTspInstance): boolean {
  const vertexCount = instance.vertexCount

  for (let from = 0; from < vertexCount; from += 1) {
    for (let via = 0; via < vertexCount; via += 1) {
      for (let to = 0; to < vertexCount; to += 1) {
        if (instance.distance(from, to) > instance.distance(from, via) + instance.distance(via, to)) {
          return false
        }
      }
    }
  }

  return true
}

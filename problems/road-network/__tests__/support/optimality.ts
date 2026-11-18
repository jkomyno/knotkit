import type { RoadNetwork } from 'src'

/** Cap on reported violations, so a broken answer prints a few lines instead of 264,346. */
const MAX_VIOLATIONS = 8

/**
 * Every reason the distances a search reported cannot be the shortest
 * distances, or an empty array when they must be.
 *
 * Three conditions together are a proof, and none is a re-implementation of
 * Dijkstra, so this catches a defect the hand-written baseline shares with the
 * package:
 *
 * 1. **Sources at zero.** Every declared source is at distance `0`.
 * 2. **No slack.** For every edge `u -> v`, `distance[u] + weight >= distance[v]`.
 *    Along any path from a source the length is therefore at least
 *    `distance[v]`, so no reported distance is too small.
 * 3. **A witness.** For every finite `distance[v]`, walking `parent` from `v`
 *    ends at a declared source, and the weights along the way sum to
 *    `distance[v]`. So some real path from a source achieves every reported
 *    distance, and no reported distance is too large.
 *
 * All three are needed. A column of zeros satisfies condition 2 for every
 * non-negative weight, a column of `Infinity` satisfies condition 3
 * vacuously, and without the source requirement in condition 3 a column of
 * zeros with no parents would pass as a forest of roots.
 *
 * Runs in `O(n + m)`: the edge scan that checks condition 2 also records the
 * cheapest edge matching each reported parent, so no per-pair map is built.
 */
export function distanceViolations(
  network: RoadNetwork,
  sources: readonly number[],
  distance: Float64Array,
  parent: Int32Array,
): string[] {
  const { vertexCount, sources: edgeSources, targets: edgeTargets, weights } = network
  const violations: string[] = []
  const isSource = new Uint8Array(vertexCount)

  for (const source of sources) {
    isSource[source] = 1

    if (distance[source] !== 0) {
      violations.push(`the source ${source} is at ${distance[source]} instead of 0`)
    }
  }

  /** The cheapest weight of an edge from each vertex's reported parent to it, or `Infinity` when none exists. */
  const parentWeight = new Float64Array(vertexCount).fill(Infinity)

  for (let edge = 0; edge < edgeSources.length; edge += 1) {
    const from = edgeSources[edge]
    const to = edgeTargets[edge]

    if (parent[to] === from && weights[edge] < parentWeight[to]) {
      parentWeight[to] = weights[edge]
    }

    const base = distance[from]

    if (base === Infinity || violations.length >= MAX_VIOLATIONS) {
      continue
    }

    const candidate = base + weights[edge]

    if (candidate < distance[to]) {
      violations.push(
        `the edge ${from} -> ${to} of ${weights[edge]} reaches ${to} in ${candidate}, under ${distance[to]}`,
      )
    }
  }

  // 0 unknown, 1 summed, 2 on the path being walked.
  const state = new Uint8Array(vertexCount)
  const totals = new Float64Array(vertexCount)

  /** The weight sum along `start`'s parent chain, or the reason the chain is not a path from a source. */
  function chainTotal(start: number): number | string {
    const path: number[] = []
    let vertex = start

    while (state[vertex] !== 1 && parent[vertex] !== -1) {
      if (state[vertex] === 2) {
        return `the parent chain from ${start} cycles`
      }

      state[vertex] = 2
      path.push(vertex)
      vertex = parent[vertex]
    }

    if (state[vertex] !== 1) {
      // `vertex` has no parent, so it is the chain's root.
      if (isSource[vertex] !== 1) {
        return `the parent chain from ${start} ends at vertex ${vertex}, which is not a source`
      }

      totals[vertex] = 0
      state[vertex] = 1
    }

    for (let index = path.length - 1; index >= 0; index -= 1) {
      const child = path[index]
      const weight = parentWeight[child]

      if (weight === Infinity) {
        return `the parent chain from ${start} crosses ${parent[child]} -> ${child}, an edge the network does not hold`
      }

      totals[child] = totals[parent[child]] + weight
      state[child] = 1
    }

    return totals[start]
  }

  for (let vertex = 0; vertex < vertexCount && violations.length < MAX_VIOLATIONS; vertex += 1) {
    const reported = distance[vertex]

    if (reported === Infinity) {
      if (parent[vertex] !== -1) {
        violations.push(`the unreached vertex ${vertex} names the parent ${parent[vertex]}`)
      }

      continue
    }

    const total = chainTotal(vertex)

    if (typeof total === 'string') {
      violations.push(total)
    } else if (total !== reported) {
      violations.push(`the parent chain from ${vertex} sums to ${total}, and its distance is ${reported}`)
    }
  }

  return violations
}

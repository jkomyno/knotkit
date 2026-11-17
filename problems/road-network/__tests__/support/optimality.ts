import type { RoadNetwork } from 'src'

/** Cap on reported violations, so a broken answer prints a few lines instead of 264,346. */
const MAX_VIOLATIONS = 8

/**
 * Every reason the distances a search reported cannot be the shortest
 * distances, or an empty array when they must be.
 *
 * Two conditions together are a proof, and neither is a re-implementation of
 * Dijkstra, so this catches a defect the hand-written baseline shares with the
 * package:
 *
 * 1. **No slack.** For every edge `u -> v`, `distance[u] + weight >= distance[v]`.
 *    Along any path from a source the length is therefore at least
 *    `distance[v]`, so no reported distance is too small.
 * 2. **A witness.** For every finite `distance[v]`, walking `parent` from `v`
 *    reaches a vertex with no parent and the weights along the way sum to
 *    `distance[v]`. So some real path achieves every reported distance, and no
 *    reported distance is too large.
 *
 * Both directions are needed. A column of zeros satisfies condition 1 for every
 * non-negative weight, and a column of `Infinity` satisfies condition 2
 * vacuously.
 *
 * Runs in `O(n + m)` once the cheapest weight per vertex pair is known, which
 * is the one `O(m)` map this builds.
 */
export function distanceViolations(
  network: RoadNetwork,
  sources: readonly number[],
  distance: Float64Array,
  parent: Int32Array,
): string[] {
  const { vertexCount, sources: edgeSources, targets: edgeTargets, weights } = network
  const violations: string[] = []

  /** The fewest metres any edge stores for one ordered pair, over repeated edges. */
  const cheapest = new Map<number, number>()

  for (let edge = 0; edge < edgeSources.length; edge += 1) {
    const key = edgeSources[edge] * vertexCount + edgeTargets[edge]
    const known = cheapest.get(key)

    if (known === undefined || weights[edge] < known) {
      cheapest.set(key, weights[edge])
    }
  }

  for (const source of sources) {
    if (distance[source] !== 0) {
      violations.push(`the source ${source} is at ${distance[source]} instead of 0`)
    }
  }

  for (let edge = 0; edge < edgeSources.length && violations.length < MAX_VIOLATIONS; edge += 1) {
    const from = edgeSources[edge]
    const base = distance[from]

    if (base === Infinity) {
      continue
    }

    const candidate = base + weights[edge]
    const to = edgeTargets[edge]

    if (candidate < distance[to]) {
      violations.push(
        `the edge ${from} -> ${to} of ${weights[edge]} reaches ${to} in ${candidate}, under ${distance[to]}`,
      )
    }
  }

  // 0 unknown, 1 summed, 2 on the path being walked.
  const state = new Uint8Array(vertexCount)
  const totals = new Float64Array(vertexCount)

  function chainTotal(start: number): number | undefined {
    const path: number[] = []
    let vertex = start

    while (parent[vertex] !== -1) {
      if (state[vertex] === 1) {
        break
      }

      if (state[vertex] === 2) {
        return undefined
      }

      state[vertex] = 2
      path.push(vertex)
      vertex = parent[vertex]
    }

    if (state[vertex] === 2) {
      return undefined
    }

    for (let index = path.length - 1; index >= 0; index -= 1) {
      const child = path[index]
      const up = parent[child]

      if (up === -1) {
        totals[child] = 0
      } else {
        const weight = cheapest.get(up * vertexCount + child)

        if (weight === undefined) {
          return undefined
        }

        totals[child] = totals[up] + weight
      }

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

    if (total === undefined) {
      violations.push(`the parent chain from ${vertex} cycles, or crosses an edge the network does not hold`)
    } else if (total !== reported) {
      violations.push(`the parent chain from ${vertex} sums to ${total}, and its distance is ${reported}`)
    }
  }

  return violations
}

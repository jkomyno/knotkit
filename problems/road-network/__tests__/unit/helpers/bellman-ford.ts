import type { RoadNetwork } from 'src'

/**
 * Least total weight from the nearest source to every vertex, by relaxing
 * every edge until a pass changes nothing.
 *
 * An oracle for the package and for `baselineDijkstra`, sharing no code with
 * either: it reads the parsed columns directly, keeps no queue, and has no
 * heap. It is the slowest of the three on purpose, so a disagreement points at
 * the two Dijkstra implementations rather than at a shared mistake.
 *
 * Terminates after at most `vertexCount - 1` passes, which is the longest
 * simple path a shortest route can take.
 */
export function bellmanFord(network: RoadNetwork, sources: Iterable<number>): Float64Array {
  const { vertexCount, sources: edgeSources, targets: edgeTargets, weights } = network
  const edgeCount = edgeSources.length
  const distance = new Float64Array(vertexCount).fill(Infinity)

  for (const source of sources) {
    distance[source] = 0
  }

  for (let pass = 0; pass < vertexCount - 1; pass += 1) {
    let changed = false

    for (let edge = 0; edge < edgeCount; edge += 1) {
      const from = edgeSources[edge]
      const base = distance[from]

      if (base === Infinity) {
        continue
      }

      const candidate = base + weights[edge]
      const to = edgeTargets[edge]

      if (candidate < distance[to]) {
        distance[to] = candidate
        changed = true
      }
    }

    if (!changed) {
      break
    }
  }

  return distance
}

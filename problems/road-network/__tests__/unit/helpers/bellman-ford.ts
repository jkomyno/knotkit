import type { RoadNetwork } from 'src'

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

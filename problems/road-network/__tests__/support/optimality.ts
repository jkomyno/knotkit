import type { RoadNetwork } from 'src'

const MAX_VIOLATIONS = 8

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

  const state = new Uint8Array(vertexCount)
  const totals = new Float64Array(vertexCount)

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

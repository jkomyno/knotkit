import type { Graph } from '../graph'
import { MinCutInvalidInputError } from '../errors'

function invalidGraph(message: string): never {
  throw new MinCutInvalidInputError('INVALID_GRAPH', message)
}

/** Validate structural graph invariants and the preconditions shared by both solvers. */
export function assertSolvableGraph(graph: Graph): void {
  const { vertexCount, edgeCount, edgeU, edgeV } = graph

  if (!Number.isSafeInteger(vertexCount) || vertexCount < 0 || vertexCount > 0x7fff_ffff) {
    invalidGraph('Graph vertexCount must be an integer in the Int32 range')
  }

  if (!Number.isSafeInteger(edgeCount) || edgeCount < 0) {
    invalidGraph('Graph edgeCount must be a non-negative safe integer')
  }

  if (
    !(edgeU instanceof Int32Array) ||
    !(edgeV instanceof Int32Array) ||
    edgeU.length !== edgeCount ||
    edgeV.length !== edgeCount
  ) {
    invalidGraph('Graph endpoint arrays must be Int32Array values matching edgeCount')
  }

  if (vertexCount < 2) {
    throw new MinCutInvalidInputError(
      'TOO_FEW_VERTICES',
      `Minimum cut requires at least two vertices, found ${vertexCount}`,
    )
  }

  const parents = new Int32Array(vertexCount)
  let componentCount = vertexCount

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    parents[vertex] = vertex
  }

  function find(start: number): number {
    let vertex = start

    while (parents[vertex] !== vertex) {
      parents[vertex] = parents[parents[vertex]]
      vertex = parents[vertex]
    }

    return vertex
  }

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const u = edgeU[edge]
    const v = edgeV[edge]

    if (u < 0 || u >= vertexCount || v < 0 || v >= vertexCount) {
      invalidGraph(`Graph edge ${edge} has an endpoint outside 0..${vertexCount - 1}`)
    }

    if (u === v) {
      invalidGraph(`Graph edge ${edge} is a self-loop at vertex ${u}`)
    }

    const rootU = find(u)
    const rootV = find(v)

    if (rootU !== rootV) {
      parents[rootV] = rootU
      componentCount -= 1
    }
  }

  if (componentCount !== 1) {
    throw new MinCutInvalidInputError(
      'DISCONNECTED_GRAPH',
      `Minimum cut requires a connected graph, found ${componentCount} components`,
    )
  }
}

/** Validate an explicit top-level trial budget. */
export function assertTrialCount(trials: number): void {
  if (!Number.isSafeInteger(trials) || trials < 1) {
    throw new MinCutInvalidInputError('INVALID_TRIAL_COUNT', 'trials must be a positive safe integer')
  }
}

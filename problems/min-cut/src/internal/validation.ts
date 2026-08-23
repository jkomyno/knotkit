import { MinCutInvalidInputError } from '../errors'
import type { Graph } from '../graph'

/** The largest vertex count an `Int32Array` endpoint can address. */
const MAX_VERTEX_COUNT = 0x7fff_ffff

/** Throw the `INVALID_GRAPH` failure every structural check in this package shares. */
export function invalidGraph(message: string): never {
  throw new MinCutInvalidInputError('INVALID_GRAPH', message)
}

/**
 * Validate a vertex count as a dense label range: a safe integer from `0`
 * through `2^31 - 1`, so every label fits an `Int32Array` slot.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_GRAPH`.
 */
export function assertVertexCount(vertexCount: number): void {
  if (!Number.isSafeInteger(vertexCount) || vertexCount < 0 || vertexCount > MAX_VERTEX_COUNT) {
    invalidGraph(`Vertex count must be an integer between 0 and ${MAX_VERTEX_COUNT}, found ${String(vertexCount)}`)
  }
}

/**
 * Validate a vertex count as one a global minimum cut is defined over: a
 * valid label range with at least two labels to put on opposite sides.
 *
 * Shared by the solvers, which read the count off a {@link Graph}, and the
 * trial estimators, which take it directly.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_GRAPH` when the count
 * is not a valid label range, or `TOO_FEW_VERTICES` when it is below two.
 */
export function assertSolvableVertexCount(vertexCount: number): void {
  assertVertexCount(vertexCount)

  if (vertexCount < 2) {
    throw new MinCutInvalidInputError(
      'TOO_FEW_VERTICES',
      `Minimum cut requires at least two vertices, found ${vertexCount}`,
    )
  }
}

/**
 * Validate the preconditions both solvers share before any contraction runs.
 *
 * Endpoint range and self-loop checks repeat what {@link graphFromEdges}
 * enforced, because `Graph` is a plain interface a caller can satisfy by
 * hand, and contraction samples endpoints straight into a disjoint set that
 * would otherwise index out of range. Connectivity is checked here rather
 * than at construction because it is a solver precondition, not a graph
 * invariant: contraction on a disconnected graph never reaches two
 * components, since no sampled edge can unite them.
 *
 * Runs in `O(n + m α(n))` with a private path-halving union-find, so the
 * check costs less than one contraction trial.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_GRAPH` for an
 * endpoint outside `0..vertexCount - 1` or a self-loop, `TOO_FEW_VERTICES`
 * below two vertices, or `DISCONNECTED_GRAPH` when the edges span more than
 * one component.
 */
export function assertSolvableGraph(graph: Graph): void {
  const { vertexCount, edgeCount, edgeU, edgeV } = graph

  assertSolvableVertexCount(vertexCount)

  if (edgeU.length !== edgeCount || edgeV.length !== edgeCount) {
    invalidGraph(`Graph endpoint arrays must both have length ${edgeCount}`)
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

/**
 * Validate an explicit top-level trial budget.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_TRIAL_COUNT` unless
 * `trials` is a positive safe integer.
 */
export function assertTrialCount(trials: number): void {
  if (!Number.isSafeInteger(trials) || trials < 1) {
    throw new MinCutInvalidInputError(
      'INVALID_TRIAL_COUNT',
      `trials must be a positive safe integer, found ${String(trials)}`,
    )
  }
}

/**
 * Validate a target failure probability for the trial estimators.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_FAILURE_PROBABILITY`
 * unless the value is a finite number strictly between 0 and 1.
 */
export function assertFailureProbability(targetFailureProbability: number): void {
  if (!Number.isFinite(targetFailureProbability) || targetFailureProbability <= 0 || targetFailureProbability >= 1) {
    throw new MinCutInvalidInputError(
      'INVALID_FAILURE_PROBABILITY',
      `targetFailureProbability must be a finite number strictly between 0 and 1, found ${String(targetFailureProbability)}`,
    )
  }
}

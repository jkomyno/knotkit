import { GRAPH_MAX_MATRIX_BYTES, GRAPH_MAX_VERTEX_COUNT, type GraphOptions } from '../graph'
import { GraphInvalidInputError } from '../errors'

/**
 * The package's one place for caller-contract bounds and their messages.
 *
 * Every factory and algorithm validates through these functions, so a vertex
 * bound, a weight rule, or a flag message is written once and cannot drift
 * between the three layouts.
 */

/** The four flags every graph carries, with the multigraph flags defaulted. */
export interface GraphShape {
  readonly vertexCount: number
  readonly directed: boolean
  readonly weighted: boolean
  readonly parallelEdges: boolean
  readonly selfLoops: boolean
}

/** Read and validate a factory's options, defaulting the two multigraph flags to `false`. */
export function readShape(options: GraphOptions, operation: string): GraphShape {
  if (options === null || typeof options !== 'object') {
    throw new GraphInvalidInputError(
      'INVALID_FLAG',
      `${operation} requires an options record, received ${describe(options)}`,
    )
  }

  return {
    vertexCount: assertVertexCount(options.vertexCount, operation),
    directed: assertFlag(options.directed, 'directed', operation),
    weighted: assertFlag(options.weighted, 'weighted', operation),
    parallelEdges: assertFlag(options.parallelEdges ?? false, 'parallelEdges', operation),
    selfLoops: assertFlag(options.selfLoops ?? false, 'selfLoops', operation),
  }
}

/** Reject any vertex count that is not an integer in `0 … GRAPH_MAX_VERTEX_COUNT`. */
export function assertVertexCount(value: unknown, operation: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > GRAPH_MAX_VERTEX_COUNT) {
    throw new GraphInvalidInputError(
      'INVALID_VERTEX_COUNT',
      `${operation} requires a vertex count in 0 … ${GRAPH_MAX_VERTEX_COUNT}, received ${describe(value)}`,
    )
  }

  return value
}

/** Reject a flag that is not a boolean, so a missing `directed` never reads as `false`. */
export function assertFlag(value: unknown, name: string, operation: string): boolean {
  if (typeof value !== 'boolean') {
    throw new GraphInvalidInputError(
      'INVALID_FLAG',
      `${operation} requires ${name} to be true or false, received ${describe(value)}`,
    )
  }

  return value
}

/** Reject any value that is not a vertex of a graph with `vertexCount` vertices. */
export function assertVertex(value: unknown, vertexCount: number, operation: string): number {
  if (!isVertex(value, vertexCount)) failVertex(value, vertexCount, operation)

  return value
}

/** Whether `value` is a vertex of a graph with `vertexCount` vertices. */
export function isVertex(value: unknown, vertexCount: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < vertexCount
}

/** Thrown for an endpoint or vertex argument outside the graph. */
export function failVertex(value: unknown, vertexCount: number, operation: string): never {
  throw new GraphInvalidInputError(
    'INVALID_VERTEX',
    vertexCount === 0
      ? `${operation} received vertex ${describe(value)}, but the graph has no vertices`
      : `${operation} requires a vertex in 0 … ${vertexCount - 1}, received ${describe(value)}`,
  )
}

/** Reject a weight or cost that is not a finite number. */
export function assertWeight(value: unknown, operation: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new GraphInvalidInputError(
      'INVALID_WEIGHT',
      `${operation} requires a finite weight, received ${describe(value)}`,
    )
  }

  return value
}

/** Thrown for an edge without a weight on a weighted graph. */
export function failMissingWeight(from: number, to: number, operation: string): never {
  throw new GraphInvalidInputError(
    'MISSING_WEIGHT',
    `${operation} requires a weight on edge ${from} -> ${to} of a weighted graph`,
  )
}

/** Thrown for an edge carrying a weight on an unweighted graph. */
export function failUnexpectedWeight(from: number, to: number, operation: string): never {
  throw new GraphInvalidInputError(
    'UNEXPECTED_WEIGHT',
    `${operation} received a weight on edge ${from} -> ${to}, but the graph is unweighted`,
  )
}

/** Thrown for an edge input that is neither a tuple of two or three numbers nor equal-length columns. */
export function failEdge(detail: string, operation: string): never {
  throw new GraphInvalidInputError('INVALID_EDGE', `${operation} ${detail}`)
}

/** Thrown for a self-loop on a graph built with `selfLoops: false`. */
export function failSelfLoop(vertex: number, operation: string): never {
  throw new GraphInvalidInputError(
    'SELF_LOOP',
    `${operation} received the self-loop ${vertex} -> ${vertex}, but the graph was built with selfLoops: false`,
  )
}

/** Thrown for a repeated edge whose weight differs, on a graph built with `parallelEdges: false`. */
export function failParallelEdge(from: number, to: number, operation: string): never {
  throw new GraphInvalidInputError(
    'PARALLEL_EDGE',
    `${operation} received a second edge ${from} -> ${to} with a different weight, but the graph was built with parallelEdges: false`,
  )
}

/** Thrown when an algorithm that needs a direction receives an undirected graph, or the reverse. */
export function failDirection(required: 'directed' | 'undirected', operation: string): never {
  throw new GraphInvalidInputError(
    required === 'directed' ? 'DIRECTED_GRAPH_REQUIRED' : 'UNDIRECTED_GRAPH_REQUIRED',
    `${operation} requires a${required === 'directed' ? ' directed' : 'n undirected'} graph`,
  )
}

/** Thrown by a walk whose graph changed while a visitor ran. */
export function failModified(): never {
  throw new GraphInvalidInputError('MODIFIED_DURING_ITERATION', 'The graph changed while a visitor walked it')
}

/** Thrown when storage would pass what this package or the runtime can allocate. */
export function failCapacity(operation: string, detail: string): never {
  throw new GraphInvalidInputError('MAX_CAPACITY_EXCEEDED', `${operation} cannot allocate storage: ${detail}`)
}

/** Thrown when an operation is handed an object the package did not produce. */
export function failForeign(operation: string): never {
  throw new GraphInvalidInputError('FOREIGN_GRAPH', `${operation} requires a Graph produced by @knotkit/graph`)
}

/** Reject an `n × n` buffer of `bytesPerCell` bytes per cell past {@link GRAPH_MAX_MATRIX_BYTES}. */
export function assertMatrixBytes(bytes: number, operation: string): void {
  if (bytes > GRAPH_MAX_MATRIX_BYTES) {
    failCapacity(operation, `${bytes} bytes exceeds GRAPH_MAX_MATRIX_BYTES (${GRAPH_MAX_MATRIX_BYTES})`)
  }
}

/** Run an allocation, surfacing a runtime refusal as `MAX_CAPACITY_EXCEEDED`. */
export function allocate<T>(create: () => T, operation: string): T {
  try {
    return create()
  } catch (error) {
    if (error instanceof RangeError) failCapacity(operation, error.message)
    throw error
  }
}

/** Render a rejected value for a message without stringifying an object graph. */
export function describe(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) {
    return String(value)
  }

  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'bigint') return `${value}n`

  return typeof value
}

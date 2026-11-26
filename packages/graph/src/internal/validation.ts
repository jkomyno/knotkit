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

/** Read and validate a factory's options, defaulting an omitted multigraph flag to `false`. */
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
    parallelEdges:
      options.parallelEdges === undefined ? false : assertFlag(options.parallelEdges, 'parallelEdges', operation),
    selfLoops: options.selfLoops === undefined ? false : assertFlag(options.selfLoops, 'selfLoops', operation),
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
  if (!isVertex(value, vertexCount)) {
    failVertex(value, vertexCount, operation)
  }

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

/**
 * Validate one edge against a graph's rules, in the order a sequence of
 * `addEdge` calls meets them: endpoints, then the weight rule, then
 * self-loops. Returns the weight to store, `1` on an unweighted graph.
 */
export function assertEdge(
  shape: Pick<GraphShape, 'vertexCount' | 'weighted' | 'selfLoops'>,
  rawFrom: unknown,
  rawTo: unknown,
  hasWeight: boolean,
  rawWeight: unknown,
  operation: string,
): number {
  const from = assertVertex(rawFrom, shape.vertexCount, operation)
  const to = assertVertex(rawTo, shape.vertexCount, operation)

  let weight = 1

  if (shape.weighted) {
    if (!hasWeight) {
      failMissingWeight(from, to, operation)
    }

    weight = assertWeight(rawWeight, operation)
  } else if (hasWeight) {
    failUnexpectedWeight(from, to, operation)
  }

  if (from === to && !shape.selfLoops) {
    failSelfLoop(from, operation)
  }

  return weight
}

/** Reject a walk cost that is not a number, `NaN`, or negative. `Infinity` is a legal cost: the edge is never taken. */
export function assertCost(value: unknown, from: number, to: number, operation: string): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new GraphInvalidInputError(
      'INVALID_WEIGHT',
      `${operation} requires a numeric cost, received ${describe(value)} for edge ${from} -> ${to}`,
    )
  }

  if (value < 0) {
    throw new GraphInvalidInputError(
      'NEGATIVE_WEIGHT',
      `${operation} requires non-negative costs, received ${value} for edge ${from} -> ${to}`,
    )
  }

  return value
}

/** Thrown when a layout that stores one cell per vertex pair is asked for parallel edges. */
export function failParallelEdgesUnsupported(operation: string): never {
  throw new GraphInvalidInputError(
    'PARALLEL_EDGES_UNSUPPORTED',
    `${operation} stores one cell per vertex pair and cannot hold parallel edges; use compressedSparseRowGraph or adjacencyListGraph`,
  )
}

/** Reject a grid dimension that is not a positive integer. */
export function assertGridDimension(value: unknown, name: string, operation: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new GraphInvalidInputError(
      'INVALID_GRID',
      `${operation} requires ${name} to be a positive integer, received ${describe(value)}`,
    )
  }

  return value
}

/** Reject a grid connectivity other than 4 or 8. */
export function assertConnectivity(value: unknown, operation: string): 4 | 8 {
  if (value !== 4 && value !== 8) {
    throw new GraphInvalidInputError(
      'INVALID_GRID',
      `${operation} requires connectivity 4 or 8, received ${describe(value)}`,
    )
  }

  return value
}

/** Reject a grid with more cells than a graph can have vertices. */
export function assertGridCells(cells: number, operation: string): number {
  if (cells > GRAPH_MAX_VERTEX_COUNT) {
    throw new GraphInvalidInputError(
      'INVALID_GRID',
      `${operation} holds ${cells} cells, more than GRAPH_MAX_VERTEX_COUNT (${GRAPH_MAX_VERTEX_COUNT})`,
    )
  }

  return cells
}

/** Thrown for a board position off a `rows × columns` grid. */
export function failCell(row: unknown, column: unknown, rows: number, columns: number): never {
  throw new GraphInvalidInputError(
    'INVALID_VERTEX',
    `cell requires a position on the ${rows} × ${columns} board, received (${describe(row)}, ${describe(column)})`,
  )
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

/** The most arcs one array of rows holds, so every position fits an `Int32Array` offset. */
export const MAX_STORED_ARCS: number = 2 ** 31 - 1

/** Reject an array of rows that would hold more than {@link MAX_STORED_ARCS} arcs. */
export function assertStoredArcs(count: number, operation: string): void {
  if (count > MAX_STORED_ARCS) {
    failCapacity(operation, `${count} stored arcs exceed the 2 ** 31 - 1 limit`)
  }
}

/** Thrown when storage would pass what this package or the runtime can allocate. */
export function failCapacity(operation: string, detail: string): never {
  throw new GraphInvalidInputError('MAX_CAPACITY_EXCEEDED', `${operation} cannot allocate storage: ${detail}`)
}

/** Thrown when an operation is handed an object the package did not produce. */
export function failForeign(operation: string): never {
  throw new GraphInvalidInputError('FOREIGN_GRAPH', `${operation} requires a Graph produced by knotkit/graph`)
}

/** The bytes an `n × n` matrix occupies: whole 32-bit words per row unweighted, or 8 bytes per cell weighted. */
export function matrixBytes(vertexCount: number, weighted: boolean): number {
  return weighted ? vertexCount * vertexCount * 8 : vertexCount * Math.ceil(vertexCount / 32) * 4
}

/** Reject an `n × n` buffer of `bytes` bytes past {@link GRAPH_MAX_MATRIX_BYTES}. */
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
    if (error instanceof RangeError) {
      failCapacity(operation, error.message)
    }

    throw error
  }
}

/** Render a rejected value for a message without stringifying an object graph. */
export function describe(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) {
    return String(value)
  }

  if (typeof value === 'string') {
    return JSON.stringify(value)
  }

  if (typeof value === 'bigint') {
    return `${value}n`
  }

  return typeof value
}

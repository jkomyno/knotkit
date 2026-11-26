import type { CompressedSparseRowGraph, GraphEdges, GraphOptions } from './graph'
import { type EdgeColumns, normalizeEdges } from './internal/edge-input'
import { graphState, lowerBound, type RowRanges, type RowReader } from './internal/storage'
import { allocate, assertStoredArcs, assertVertex, type GraphShape, isVertex, readShape } from './internal/validation'

/**
 * An immutable graph stored as compressed sparse rows: one `Int32Array` of row
 * offsets and one flat array of neighbor ids, plus a flat `Float64Array` of
 * weights when the graph is weighted.
 *
 * It is the layout for an edge set known up front: `4(n + 1) + 4m'` bytes, plus
 * `8m'` when weighted, where `m'` is the stored arcs (`2m` undirected). Rows
 * are contiguous, so a walk reads memory in order. A directed graph counts its
 * in-degrees into one `Int32Array` on the first `inDegree` call, and builds
 * its transposed rows only on the first `forEachPredecessor` call, keeping
 * them and dropping the counts.
 *
 * @param options - The vertex count, the two required flags, the multigraph flags, and the edges.
 *
 * @throws {GraphInvalidInputError} With code `INVALID_VERTEX_COUNT`, `INVALID_FLAG`, `INVALID_EDGE`,
 * `INVALID_VERTEX`, `MISSING_WEIGHT`, `UNEXPECTED_WEIGHT`, `INVALID_WEIGHT`, `SELF_LOOP`, or `PARALLEL_EDGE`
 * when an option or an edge breaks the contract, or `MAX_CAPACITY_EXCEEDED` when storage cannot be allocated.
 *
 * @example
 * ```ts
 * const graph = compressedSparseRowGraph({
 *   vertexCount: 4,
 *   directed: true,
 *   weighted: false,
 *   edges: [[0, 1], [0, 2], [1, 3], [2, 3]],
 * })
 * graph.neighbors(0) // Int32Array [1, 2]
 * ```
 */
export function compressedSparseRowGraph(options: GraphOptions): CompressedSparseRowGraph {
  const operation = 'compressedSparseRowGraph'
  const shape = readShape(options, operation)

  return buildCompressedSparseRow(shape, normalizeEdges(shape, options.edges, operation), operation)
}

/** Packed rows: row `u` is `targets[offsets[u] … offsets[u + 1] - 1]`. */
interface PackedRows {
  readonly offsets: Int32Array
  readonly targets: Int32Array
  readonly weights: Float64Array | undefined
}

/**
 * Build packed rows from columns already in canonical order. The factory and
 * `deserializeGraph` both end here, so decoded columns are not staged twice.
 */
export function buildCompressedSparseRow(
  shape: GraphShape,
  columns: EdgeColumns,
  operation: string,
): CompressedSparseRowGraph {
  const { vertexCount, directed, weighted } = shape
  const rows = packRowsOrFail(shape, columns, operation)
  const { offsets, targets, weights } = rows
  const edgeCount = columns.count

  // Built on first use when directed: `inDegrees` costs 4n bytes, `transpose` the whole reversed rows.
  let inDegrees: Int32Array | undefined
  let transpose: PackedRows | undefined

  const predecessorRows = (): PackedRows => {
    if (!directed) {
      return rows
    }

    if (transpose === undefined) {
      transpose = allocate(() => transposeRows(rows, vertexCount), 'forEachPredecessor')
      // The transposed offsets answer inDegree from here on.
      inDegrees = undefined
    }

    return transpose
  }
  const graph: CompressedSparseRowGraph = {
    kind: 'compressed-sparse-row',
    vertexCount,
    edgeCount,
    directed,
    weighted,
    parallelEdges: shape.parallelEdges,
    selfLoops: shape.selfLoops,
    hasEdge: (from, to) => {
      if (!isVertex(from, vertexCount) || !isVertex(to, vertexCount)) {
        return false
      }

      const end = offsets[from + 1]
      const position = lowerBound(targets, offsets[from], end, to)

      return position < end && targets[position] === to
    },
    outDegree: (vertex) => {
      assertVertex(vertex, vertexCount, 'outDegree')
      return offsets[vertex + 1] - offsets[vertex]
    },
    inDegree: (vertex) => {
      assertVertex(vertex, vertexCount, 'inDegree')
      const packed = directed ? transpose : rows

      if (packed !== undefined) {
        return packed.offsets[vertex + 1] - packed.offsets[vertex]
      }

      inDegrees ??= allocate(() => countInDegrees(targets, vertexCount), 'inDegree')
      return inDegrees[vertex]
    },
    forEachNeighbor: (vertex, visit) => {
      assertVertex(vertex, vertexCount, 'forEachNeighbor')
      walk(rows, vertex, visit)
    },
    forEachPredecessor: (vertex, visit) => {
      assertVertex(vertex, vertexCount, 'forEachPredecessor')
      walk(predecessorRows(), vertex, visit)
    },
    neighbors: (vertex) => {
      assertVertex(vertex, vertexCount, 'neighbors')
      return targets.slice(offsets[vertex], offsets[vertex + 1])
    },
    edges: () => packedEdges(rows, vertexCount, directed, edgeCount),
  }
  // Packed rows never move, so every cursor shares one view of where they sit.
  const ranges: RowRanges = { starts: offsets, ends: offsets.subarray(1) }

  graphState.attach(graph, {
    reader: () => {
      const reader: RowReader = {
        ranges,
        targets,
        weights,
        start: 0,
        end: 0,
        load(vertex) {
          reader.start = offsets[vertex]
          reader.end = offsets[vertex + 1]
        },
      }

      return reader
    },
  })

  return Object.freeze(graph)
}

/** Visit one packed row, reporting weight `1` when the rows carry no weights. */
function walk(packed: PackedRows, vertex: number, visit: (vertex: number, weight: number) => void): void {
  const rowTargets = packed.targets
  const rowWeights = packed.weights

  for (let index = packed.offsets[vertex], end = packed.offsets[vertex + 1]; index < end; index += 1) {
    visit(rowTargets[index], rowWeights === undefined ? 1 : rowWeights[index])
  }
}

/**
 * Pack the rows in a scope of their own: a closure over `columns` inside the
 * factory would share its context with every member and keep the input
 * columns alive beside the rows.
 */
function packRowsOrFail(shape: GraphShape, columns: EdgeColumns, operation: string): PackedRows {
  return allocate(() => packRows(shape, columns, operation), operation)
}

function packRows(shape: GraphShape, columns: EdgeColumns, operation: string): PackedRows {
  const { vertexCount, directed } = shape
  const { sources, count } = columns
  const offsets = new Int32Array(vertexCount + 1)

  if (directed) {
    // Canonical columns are already ordered by source, then target: they are the rows.
    for (let index = 0; index < count; index += 1) {
      offsets[sources[index] + 1] += 1
    }

    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      offsets[vertex + 1] += offsets[vertex]
    }

    return { offsets, targets: columns.targets, weights: columns.weights }
  }

  const { targets, weights } = columns

  let arcs = 0

  for (let index = 0; index < count; index += 1) {
    offsets[sources[index] + 1] += 1
    arcs += 1

    if (sources[index] !== targets[index]) {
      offsets[targets[index] + 1] += 1
      arcs += 1
    }
  }

  assertStoredArcs(arcs, operation)

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    offsets[vertex + 1] += offsets[vertex]
  }

  // Edges arrive ordered by source with source <= target, so row v receives its
  // smaller neighbors (from edges whose target is v) before its larger ones, each
  // group ascending, and parallel copies keep their insertion order.
  const cursor = offsets.slice(0, vertexCount)
  const rowTargets = new Int32Array(arcs)
  const rowWeights = weights === undefined ? undefined : new Float64Array(arcs)

  for (let index = 0; index < count; index += 1) {
    const source = sources[index]
    const target = targets[index]

    rowTargets[cursor[source]] = target

    if (rowWeights !== undefined && weights !== undefined) {
      rowWeights[cursor[source]] = weights[index]
    }

    cursor[source] += 1

    if (source !== target) {
      rowTargets[cursor[target]] = source

      if (rowWeights !== undefined && weights !== undefined) {
        rowWeights[cursor[target]] = weights[index]
      }

      cursor[target] += 1
    }
  }

  return { offsets, targets: rowTargets, weights: rowWeights }
}

/** How many stored arcs enter each vertex: a histogram of the targets. */
function countInDegrees(targets: Int32Array, vertexCount: number): Int32Array {
  const counts = new Int32Array(vertexCount)

  for (let index = 0; index < targets.length; index += 1) {
    counts[targets[index]] += 1
  }

  return counts
}

function transposeRows(rows: PackedRows, vertexCount: number): PackedRows {
  const { offsets, targets, weights } = rows
  const arcs = targets.length
  const transposedOffsets = new Int32Array(vertexCount + 1)

  for (let index = 0; index < arcs; index += 1) {
    transposedOffsets[targets[index] + 1] += 1
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    transposedOffsets[vertex + 1] += transposedOffsets[vertex]
  }

  const cursor = transposedOffsets.slice(0, vertexCount)
  const sources = new Int32Array(arcs)
  const transposedWeights = weights === undefined ? undefined : new Float64Array(arcs)

  for (let source = 0; source < vertexCount; source += 1) {
    for (let index = offsets[source], end = offsets[source + 1]; index < end; index += 1) {
      const position = cursor[targets[index]]

      sources[position] = source

      if (transposedWeights !== undefined && weights !== undefined) {
        transposedWeights[position] = weights[index]
      }

      cursor[targets[index]] = position + 1
    }
  }

  return { offsets: transposedOffsets, targets: sources, weights: transposedWeights }
}

function packedEdges(rows: PackedRows, vertexCount: number, directed: boolean, edgeCount: number): GraphEdges {
  const { offsets, targets, weights } = rows
  const sources = new Int32Array(edgeCount)
  const edgeTargets = new Int32Array(edgeCount)
  const edgeWeights = weights === undefined ? undefined : new Float64Array(edgeCount)

  let edge = 0

  for (let source = 0; source < vertexCount; source += 1) {
    for (let index = offsets[source], end = offsets[source + 1]; index < end; index += 1) {
      const target = targets[index]

      if (!directed && target < source) {
        continue
      }

      sources[edge] = source
      edgeTargets[edge] = target

      if (edgeWeights !== undefined && weights !== undefined) {
        edgeWeights[edge] = weights[index]
      }

      edge += 1
    }
  }

  return { sources, targets: edgeTargets, weights: edgeWeights }
}

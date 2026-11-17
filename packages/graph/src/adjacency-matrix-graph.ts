import { GraphInvalidInputError } from './errors'
import type { Graph, GraphEdges, GraphOptions } from './graph'
import { type EdgeColumns, normalizeEdges } from './internal/edge-input'
import { graphState, type RowReader } from './internal/storage'
import { allocate, assertMatrixBytes, assertVertex, type GraphShape, isVertex, readShape } from './internal/validation'

/**
 * An immutable graph stored as a dense `n × n` matrix: one bit per vertex pair
 * when unweighted, or one `Float64Array` cell per pair when weighted, with
 * `Infinity` for "no edge".
 *
 * `hasEdge` is `O(1)`, and an unweighted dense graph costs `n² / 8` bytes
 * whatever its edge count. A row walk costs `O(n / 32 + d)` unweighted and
 * `O(n)` weighted, so on a sparse graph every traversal pays for the absent
 * edges. Storage is checked against `GRAPH_MAX_MATRIX_BYTES` before it is
 * allocated. One cell per pair means the matrix cannot hold parallel edges.
 *
 * @param options - The vertex count, the two required flags, `selfLoops`, and the edges.
 *
 * @throws {GraphInvalidInputError} With code `PARALLEL_EDGES_UNSUPPORTED` for `parallelEdges: true`;
 * `MAX_CAPACITY_EXCEEDED` when the matrix would pass `GRAPH_MAX_MATRIX_BYTES` or the runtime refuses it; or
 * `INVALID_VERTEX_COUNT`, `INVALID_FLAG`, `INVALID_EDGE`, `INVALID_VERTEX`, `MISSING_WEIGHT`,
 * `UNEXPECTED_WEIGHT`, `INVALID_WEIGHT`, `SELF_LOOP`, or `PARALLEL_EDGE` when an option or an edge breaks the
 * contract.
 *
 * @example
 * ```ts
 * const graph = adjacencyMatrixGraph({ vertexCount: 3, directed: true, weighted: true, edges: [[0, 2, 4]] })
 * graph.hasEdge(0, 2) // true
 * ```
 */
export function adjacencyMatrixGraph(options: GraphOptions): Graph {
  const operation = 'adjacencyMatrixGraph'
  const shape = readShape(options, operation)
  if (shape.parallelEdges) {
    throw new GraphInvalidInputError(
      'PARALLEL_EDGES_UNSUPPORTED',
      `${operation} stores one cell per vertex pair and cannot hold parallel edges; use compressedSparseRowGraph or adjacencyListGraph`,
    )
  }

  assertMatrixBytes(matrixBytes(shape.vertexCount, shape.weighted), operation)
  return buildAdjacencyMatrix(shape, normalizeEdges(shape, options.edges, operation), operation)
}

/** The bytes an `n × n` matrix of this weighting occupies: whole 32-bit words per row, or 8 bytes per cell. */
export function matrixBytes(vertexCount: number, weighted: boolean): number {
  return weighted ? vertexCount * vertexCount * 8 : vertexCount * Math.ceil(vertexCount / 32) * 4
}

/** Row `u` is `bits[u * wordsPerRow … ]` when unweighted, or `cells[u * n … ]` when weighted. */
interface Matrix {
  readonly bits: Uint32Array | undefined
  readonly cells: Float64Array | undefined
  readonly wordsPerRow: number
}

function buildAdjacencyMatrix(shape: GraphShape, columns: EdgeColumns, operation: string): Graph {
  const { vertexCount, directed, weighted } = shape
  const wordsPerRow = Math.ceil(vertexCount / 32)
  const { bits, cells } = allocate(
    () => ({
      bits: weighted ? undefined : new Uint32Array(vertexCount * wordsPerRow),
      cells: weighted ? new Float64Array(vertexCount * vertexCount).fill(Infinity) : undefined,
    }),
    operation,
  )
  const matrix: Matrix = { bits, cells, wordsPerRow }
  const outDegrees = new Int32Array(vertexCount)
  const inDegrees = directed ? new Int32Array(vertexCount) : outDegrees

  const set = (from: number, to: number, weight: number): void => {
    if (cells !== undefined) cells[from * vertexCount + to] = weight
    else if (bits !== undefined) bits[from * wordsPerRow + (to >>> 5)] |= 1 << (to & 31)
  }

  const { sources, targets, weights, count } = columns
  for (let index = 0; index < count; index += 1) {
    const source = sources[index]
    const target = targets[index]
    const weight = weights === undefined ? 1 : weights[index]
    set(source, target, weight)
    outDegrees[source] += 1
    if (directed) inDegrees[target] += 1
    else if (source !== target) {
      set(target, source, weight)
      outDegrees[target] += 1
    }
  }

  const has = (from: number, to: number): boolean =>
    cells !== undefined
      ? cells[from * vertexCount + to] !== Infinity
      : ((bits![from * wordsPerRow + (to >>> 5)] >>> (to & 31)) & 1) === 1

  const walkColumn = (vertex: number, visit: (vertex: number, weight: number) => void): void => {
    for (let source = 0; source < vertexCount; source += 1) {
      if (has(source, vertex)) visit(source, cells === undefined ? 1 : cells[source * vertexCount + vertex])
    }
  }

  const graph: Graph = {
    kind: 'adjacency-matrix',
    vertexCount,
    edgeCount: count,
    directed,
    weighted,
    parallelEdges: false,
    selfLoops: shape.selfLoops,
    hasEdge: (from, to) => isVertex(from, vertexCount) && isVertex(to, vertexCount) && has(from, to),
    outDegree: (vertex) => outDegrees[assertVertex(vertex, vertexCount, 'outDegree')],
    inDegree: (vertex) => inDegrees[assertVertex(vertex, vertexCount, 'inDegree')],
    forEachNeighbor: (vertex, visit) => {
      assertVertex(vertex, vertexCount, 'forEachNeighbor')
      scanRow(matrix, vertexCount, vertex, visit)
    },
    forEachPredecessor: (vertex, visit) => {
      assertVertex(vertex, vertexCount, 'forEachPredecessor')
      if (directed) walkColumn(vertex, visit)
      else scanRow(matrix, vertexCount, vertex, visit)
    },
    neighbors: (vertex) => {
      assertVertex(vertex, vertexCount, 'neighbors')
      const row = new Int32Array(outDegrees[vertex])
      let index = 0
      scanRow(matrix, vertexCount, vertex, (neighbor) => {
        row[index] = neighbor
        index += 1
      })
      return row
    },
    edges: () => matrixEdges(matrix, vertexCount, directed, count),
  }

  graphState.attach(graph, {
    kind: 'adjacency-matrix',
    shape,
    reader: () => {
      let maximum = 0
      for (let vertex = 0; vertex < vertexCount; vertex += 1) maximum = Math.max(maximum, outDegrees[vertex])
      const scratchTargets = new Int32Array(maximum)
      const scratchWeights = cells === undefined ? undefined : new Float64Array(maximum)
      let filled = 0
      const visit = (neighbor: number, weight: number): void => {
        scratchTargets[filled] = neighbor
        if (scratchWeights !== undefined) scratchWeights[filled] = weight
        filled += 1
      }

      const reader: RowReader = {
        targets: scratchTargets,
        weights: scratchWeights,
        start: 0,
        end: 0,
        load(vertex) {
          filled = 0
          scanRow(matrix, vertexCount, vertex, visit)
          reader.end = filled
        },
      }
      return reader
    },
  })

  return Object.freeze(graph)
}

/** Visit row `vertex` in ascending column order: set bits a word at a time, or finite cells. */
function scanRow(
  matrix: Matrix,
  vertexCount: number,
  vertex: number,
  visit: (vertex: number, weight: number) => void,
): void {
  const { bits, cells, wordsPerRow } = matrix
  if (cells !== undefined) {
    const base = vertex * vertexCount
    for (let column = 0; column < vertexCount; column += 1) {
      const weight = cells[base + column]
      if (weight !== Infinity) visit(column, weight)
    }

    return
  }

  const base = vertex * wordsPerRow
  for (let word = 0; word < wordsPerRow; word += 1) {
    let remaining = bits![base + word]
    while (remaining !== 0) {
      const lowest = remaining & -remaining
      visit(word * 32 + 31 - Math.clz32(lowest), 1)
      remaining ^= lowest
    }
  }
}

function matrixEdges(matrix: Matrix, vertexCount: number, directed: boolean, edgeCount: number): GraphEdges {
  const sources = new Int32Array(edgeCount)
  const targets = new Int32Array(edgeCount)
  const weights = matrix.cells === undefined ? undefined : new Float64Array(edgeCount)
  let edge = 0
  for (let source = 0; source < vertexCount; source += 1) {
    scanRow(matrix, vertexCount, source, (target, weight) => {
      if (!directed && target < source) return
      sources[edge] = source
      targets[edge] = target
      if (weights !== undefined) weights[edge] = weight
      edge += 1
    })
  }

  return { sources, targets, weights }
}

import { GRAPH_MAX_VERTEX_COUNT, type GraphEdges, type GraphOptions, type MutableGraph } from './graph'
import { type EdgeColumns, normalizeEdges } from './internal/edge-input'
import { graphState, lowerBound, type RowReader, upperBound } from './internal/storage'
import {
  allocate,
  assertVertex,
  assertWeight,
  failCapacity,
  failMissingWeight,
  failModified,
  failParallelEdge,
  failSelfLoop,
  failUnexpectedWeight,
  type GraphShape,
  isVertex,
  readShape,
} from './internal/validation'

/**
 * A mutable graph stored as one sorted row per vertex: a growable `Int32Array`
 * of neighbor ids, plus a parallel `Float64Array` of weights when the graph is
 * weighted.
 *
 * It is the one layout that grows after construction, through `addVertex`,
 * `addEdge`, and `deleteEdge`. A row is allocated on its first edge, so an
 * isolated vertex costs one array slot. A directed graph also keeps a reverse
 * row per vertex for predecessor queries, which doubles its edge memory.
 *
 * `addEdge` keeps the row sorted, which costs `O(log d + d)` for a vertex of
 * degree `d`. Building from `options.edges` is `O(n + m)`, so a large edge set
 * known up front belongs in `options.edges` rather than in a loop of
 * `addEdge` calls.
 *
 * @param options - The vertex count, the two required flags, the multigraph flags, and the edges.
 *
 * @throws {GraphInvalidInputError} With code `INVALID_VERTEX_COUNT`, `INVALID_FLAG`, `INVALID_EDGE`,
 * `INVALID_VERTEX`, `MISSING_WEIGHT`, `UNEXPECTED_WEIGHT`, `INVALID_WEIGHT`, `SELF_LOOP`, or `PARALLEL_EDGE`
 * when an option or an edge breaks the contract, or `MAX_CAPACITY_EXCEEDED` when storage cannot be allocated.
 *
 * @example
 * ```ts
 * const graph = adjacencyListGraph({ vertexCount: 2, directed: false, weighted: true })
 * const city = graph.addVertex() // 2
 * graph.addEdge(0, city, 7)
 * graph.hasEdge(city, 0) // true
 * ```
 */
export function adjacencyListGraph(options: GraphOptions): MutableGraph {
  const operation = 'adjacencyListGraph'
  const shape = readShape(options, operation)
  return buildAdjacencyList(shape, normalizeEdges(shape, options.edges, operation), operation)
}

const EMPTY_TARGETS = new Int32Array(0)
const EMPTY_WEIGHTS = new Float64Array(0)

/**
 * One row per vertex; row `u` is `targets[u][0 … lengths[u] - 1]`, with spare capacity after it.
 *
 * Rows are typed arrays rather than `number[]`: a breadth-first search over
 * 100,000 rows of degree 10 ran 89 against 69 searches per second on JSC and
 * 55 against 42 on V8. The cost is memory: each non-empty row carries a typed
 * array's object overhead, about 200 bytes on V8.
 */
interface Rows {
  readonly targets: Int32Array[]
  readonly weights: Float64Array[] | undefined
  readonly lengths: number[]
}

function buildAdjacencyList(shape: GraphShape, columns: EdgeColumns, operation: string): MutableGraph {
  const { directed, weighted, parallelEdges, selfLoops } = shape
  let vertexCount = shape.vertexCount
  let edgeCount = columns.count
  // Bumped by every mutation, so a walk can tell that a visitor changed the graph under it.
  let modifications = 0

  const out = allocate(() => emptyRows(vertexCount, weighted), operation)
  const into = directed ? allocate(() => emptyRows(vertexCount, weighted), operation) : out
  fillRowsOrFail(shape, columns, out, into, operation)

  const walk = (rows: Rows, vertex: number, visit: (vertex: number, weight: number) => void): void => {
    const captured = modifications
    const targets = rows.targets[vertex]
    const weights = rows.weights?.[vertex]
    const length = rows.lengths[vertex]
    for (let index = 0; index < length; index += 1) {
      visit(targets[index], weights === undefined ? 1 : weights[index])
      if (modifications !== captured) failModified()
    }
  }

  const graph: MutableGraph = {
    kind: 'adjacency-list',
    get vertexCount() {
      return vertexCount
    },
    get edgeCount() {
      return edgeCount
    },
    directed,
    weighted,
    parallelEdges,
    selfLoops,
    hasEdge: (from, to) => {
      if (!isVertex(from, vertexCount) || !isVertex(to, vertexCount)) return false
      const row = out.targets[from]
      const length = out.lengths[from]
      const position = lowerBound(row, 0, length, to)
      return position < length && row[position] === to
    },
    outDegree: (vertex) => out.lengths[assertVertex(vertex, vertexCount, 'outDegree')],
    inDegree: (vertex) => into.lengths[assertVertex(vertex, vertexCount, 'inDegree')],
    forEachNeighbor: (vertex, visit) => walk(out, assertVertex(vertex, vertexCount, 'forEachNeighbor'), visit),
    forEachPredecessor: (vertex, visit) => walk(into, assertVertex(vertex, vertexCount, 'forEachPredecessor'), visit),
    neighbors: (vertex) => {
      assertVertex(vertex, vertexCount, 'neighbors')
      return out.targets[vertex].slice(0, out.lengths[vertex])
    },
    edges: () => rowEdges(out, vertexCount, directed, edgeCount),
    addVertex: () => {
      if (vertexCount === GRAPH_MAX_VERTEX_COUNT) {
        failCapacity('addVertex', `the graph already holds GRAPH_MAX_VERTEX_COUNT (${GRAPH_MAX_VERTEX_COUNT}) vertices`)
      }

      allocate(() => {
        appendRow(out)
        if (directed) appendRow(into)
      }, 'addVertex')
      vertexCount += 1
      modifications += 1
      return vertexCount - 1
    },
    addEdge: (from, to, weight) => {
      const label = 'addEdge'
      assertVertex(from, vertexCount, label)
      assertVertex(to, vertexCount, label)
      let stored = 1
      if (weighted) {
        if (weight === undefined) failMissingWeight(from, to, label)
        stored = assertWeight(weight, label)
      } else if (weight !== undefined) {
        failUnexpectedWeight(from, to, label)
      }

      if (from === to && !selfLoops) failSelfLoop(from, label)

      const row = out.targets[from]
      const length = out.lengths[from]
      const position = upperBound(row, 0, length, to)
      if (!parallelEdges && position > 0 && row[position - 1] === to) {
        if (out.weights === undefined || out.weights[from][lowerBound(row, 0, length, to)] === stored) return false
        failParallelEdge(from, to, label)
      }

      allocate(() => {
        insert(out, from, position, to, stored)
        if (directed) insert(into, to, upperBound(into.targets[to], 0, into.lengths[to], from), from, stored)
        else if (from !== to) insert(out, to, upperBound(out.targets[to], 0, out.lengths[to], from), from, stored)
      }, label)
      edgeCount += 1
      modifications += 1
      return true
    },
    deleteEdge: (from, to) => {
      assertVertex(from, vertexCount, 'deleteEdge')
      assertVertex(to, vertexCount, 'deleteEdge')
      const copies = cut(out, from, to)
      if (copies === 0) return false

      if (directed) cut(into, to, from)
      else if (from !== to) cut(out, to, from)
      edgeCount -= copies
      modifications += 1
      return true
    },
  }

  graphState.attach(graph, {
    kind: 'adjacency-list',
    shape,
    reader: () => {
      const captured = modifications
      const reader: RowReader = {
        targets: EMPTY_TARGETS,
        weights: undefined,
        start: 0,
        end: 0,
        load(vertex) {
          if (modifications !== captured) failModified()
          reader.targets = out.targets[vertex]
          reader.weights = out.weights?.[vertex]
          reader.end = out.lengths[vertex]
        },
      }
      return reader
    },
  })

  return Object.freeze(graph)
}

function emptyRows(vertexCount: number, weighted: boolean): Rows {
  return {
    targets: Array.from<Int32Array>({ length: vertexCount }).fill(EMPTY_TARGETS),
    weights: weighted ? Array.from<Float64Array>({ length: vertexCount }).fill(EMPTY_WEIGHTS) : undefined,
    lengths: Array.from<number>({ length: vertexCount }).fill(0),
  }
}

function appendRow(rows: Rows): void {
  rows.targets.push(EMPTY_TARGETS)
  rows.weights?.push(EMPTY_WEIGHTS)
  rows.lengths.push(0)
}

/**
 * Fill the rows in a scope of their own: a closure over `columns` inside the
 * factory would share its context with every member and keep the input
 * columns alive beside the rows.
 */
function fillRowsOrFail(shape: GraphShape, columns: EdgeColumns, out: Rows, into: Rows, operation: string): void {
  allocate(() => fillRows(shape, columns, out, into), operation)
}

/**
 * Fill rows from canonical columns in `O(n + m)`: size every row exactly, then
 * place each arc. Columns arrive ordered by source with `source <= target` when
 * undirected, so every row comes out ascending, as {@link insert} keeps it.
 */
function fillRows(shape: GraphShape, columns: EdgeColumns, out: Rows, into: Rows): void {
  const { sources, targets, weights, count } = columns
  const reverse = shape.directed
  for (let index = 0; index < count; index += 1) {
    out.lengths[sources[index]] += 1
    if (reverse) into.lengths[targets[index]] += 1
    else if (sources[index] !== targets[index]) out.lengths[targets[index]] += 1
  }

  for (const rows of reverse ? [out, into] : [out]) {
    for (let vertex = 0; vertex < rows.lengths.length; vertex += 1) {
      const length = rows.lengths[vertex]
      if (length === 0) continue
      rows.targets[vertex] = new Int32Array(length)
      if (rows.weights !== undefined) rows.weights[vertex] = new Float64Array(length)
      rows.lengths[vertex] = 0
    }
  }

  for (let index = 0; index < count; index += 1) {
    const source = sources[index]
    const target = targets[index]
    const weight = weights === undefined ? 1 : weights[index]
    place(out, source, target, weight)
    if (reverse) place(into, target, source, weight)
    else if (source !== target) place(out, target, source, weight)
  }
}

function place(rows: Rows, vertex: number, target: number, weight: number): void {
  const length = rows.lengths[vertex]
  rows.targets[vertex][length] = target
  if (rows.weights !== undefined) rows.weights[vertex][length] = weight
  rows.lengths[vertex] = length + 1
}

/** Insert one arc at `position` in row `vertex`, doubling the row's capacity when it is full. */
function insert(rows: Rows, vertex: number, position: number, target: number, weight: number): void {
  const length = rows.lengths[vertex]
  let targets = rows.targets[vertex]
  let weights = rows.weights?.[vertex]
  if (length === targets.length) {
    const capacity = Math.max(4, length * 2)
    const grownTargets = new Int32Array(capacity)
    grownTargets.set(targets)
    targets = grownTargets
    rows.targets[vertex] = targets
    if (weights !== undefined && rows.weights !== undefined) {
      const grownWeights = new Float64Array(capacity)
      grownWeights.set(weights)
      weights = grownWeights
      rows.weights[vertex] = weights
    }
  }

  targets.copyWithin(position + 1, position, length)
  targets[position] = target
  if (weights !== undefined) {
    weights.copyWithin(position + 1, position, length)
    weights[position] = weight
  }

  rows.lengths[vertex] = length + 1
}

/** Remove every copy of `target` from row `vertex`, returning how many there were. */
function cut(rows: Rows, vertex: number, target: number): number {
  const targets = rows.targets[vertex]
  const length = rows.lengths[vertex]
  const low = lowerBound(targets, 0, length, target)
  const high = upperBound(targets, low, length, target)
  const copies = high - low
  if (copies === 0) return 0

  targets.copyWithin(low, high, length)
  rows.weights?.[vertex].copyWithin(low, high, length)
  rows.lengths[vertex] = length - copies
  return copies
}

function rowEdges(rows: Rows, vertexCount: number, directed: boolean, edgeCount: number): GraphEdges {
  const sources = new Int32Array(edgeCount)
  const edgeTargets = new Int32Array(edgeCount)
  const edgeWeights = rows.weights === undefined ? undefined : new Float64Array(edgeCount)
  let edge = 0
  for (let source = 0; source < vertexCount; source += 1) {
    const targets = rows.targets[source]
    const weights = rows.weights?.[source]
    for (let index = 0, length = rows.lengths[source]; index < length; index += 1) {
      const target = targets[index]
      if (!directed && target < source) continue
      sources[edge] = source
      edgeTargets[edge] = target
      if (edgeWeights !== undefined && weights !== undefined) edgeWeights[edge] = weights[index]
      edge += 1
    }
  }

  return { sources, targets: edgeTargets, weights: edgeWeights }
}

import { GRAPH_MAX_VERTEX_COUNT, type GraphEdges, type GraphOptions, type MutableGraph } from './graph'
import { type EdgeColumns, normalizeEdges } from './internal/edge-input'
import { graphState, lowerBound, type RowReader, upperBound } from './internal/storage'
import {
  allocate,
  assertEdge,
  assertStoredArcs,
  assertVertex,
  failCapacity,
  failModified,
  failParallelEdge,
  type GraphShape,
  isVertex,
  MAX_STORED_ARCS,
  readShape,
} from './internal/validation'

/**
 * A mutable graph stored as one sorted row per vertex, each row a slot with
 * spare capacity in one shared `Int32Array` of neighbor ids, plus a parallel
 * `Float64Array` of weights when the graph is weighted.
 *
 * It is the one layout that grows after construction, through `addVertex`,
 * `addEdge`, and `deleteEdge`. A row that outgrows its slot moves to the end
 * of the shared array with doubled capacity, and the array is compacted once
 * dead slots and spare capacity outweigh the stored arcs, so a graph that
 * shrinks gives its memory back. An isolated vertex costs 12 bytes. A directed
 * graph also keeps a reverse row per vertex for predecessor queries, which
 * doubles its memory.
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

/** The capacity a row's first slot gets; every later move doubles it. */
const MIN_ROW_CAPACITY = 4

/**
 * Dead slots and spare capacity a graph tolerates beyond half a slot per stored
 * arc and per vertex before it compacts. The bound keeps a tiny graph from
 * compacting on every mutation.
 */
const COMPACTION_SLACK = 16

/**
 * The rows of one direction, each a slot in one shared arena: row `u` is
 * `targets[starts[u] … ends[u] - 1]`, with weights at the same positions, and
 * the slot runs on to `starts[u] + capacities[u]`.
 *
 * A row that outgrows its slot moves to the end of the arena with doubled
 * capacity, or grows in place when its slot is already last. Its old slot stays
 * dead until a compaction rewrites every row back to back, in vertex order and
 * at its exact length, into arrays sized to the stored arcs. Compaction runs
 * when dead slots and spare capacity pass half the stored arcs plus half the
 * vertex count, after a deletion or in place of growing the arena, so it is paid
 * for by the moves and deletions that created the waste.
 *
 * One arena rather than one typed array per row: at 100,000 vertices of
 * degree 10 it takes 4.6 bytes per stored arc undirected and 5.2 directed,
 * counting reverse rows, where separate rows took 299 and 546 bytes per vertex
 * on V8. A breadth-first search over it ran within 1.3 times of compressed
 * sparse rows on JSC and V8 at every degree measured, and within 1.11 times
 * from degree 10 up, where separate rows ran 3.9 and 4.2 times slower at
 * degree 10.
 *
 * Growth and compaction always write fresh arrays, never the ones a cursor
 * already holds, so a cursor taken before a mutation reads a consistent row
 * until its modification check stops it.
 */
interface RowArena {
  targets: Int32Array
  weights: Float64Array | undefined
  starts: Int32Array
  ends: Int32Array
  capacities: Int32Array
  /** Arena positions handed out to slots; every position from `used` on is free. */
  used: number
  /** Stored arcs: the sum of the row lengths. */
  arcs: number
}

/**
 * Build the rows from columns already in canonical order. The factory and
 * `deserializeGraph` both end here, so decoded columns are not staged twice.
 */
export function buildAdjacencyList(shape: GraphShape, columns: EdgeColumns, operation: string): MutableGraph {
  const { directed, weighted, parallelEdges, selfLoops } = shape

  let vertexCount = shape.vertexCount
  let edgeCount = columns.count
  // Bumped by every mutation, so a walk can tell that a visitor changed the graph under it.
  let modifications = 0

  const out = allocate(() => emptyArena(vertexCount, weighted), operation)
  const into = directed ? allocate(() => emptyArena(vertexCount, weighted), operation) : out

  fillArenasOrFail(shape, columns, out, into, operation)

  const walk = (rows: RowArena, vertex: number, visit: (vertex: number, weight: number) => void): void => {
    const captured = modifications
    const { targets, weights } = rows

    for (let index = rows.starts[vertex], end = rows.ends[vertex]; index < end; index += 1) {
      visit(targets[index], weights === undefined ? 1 : weights[index])

      if (modifications !== captured) {
        failModified()
      }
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
      if (!isVertex(from, vertexCount) || !isVertex(to, vertexCount)) {
        return false
      }

      const end = out.ends[from]
      const position = lowerBound(out.targets, out.starts[from], end, to)

      return position < end && out.targets[position] === to
    },
    outDegree: (vertex) => rowLength(out, assertVertex(vertex, vertexCount, 'outDegree')),
    inDegree: (vertex) => rowLength(into, assertVertex(vertex, vertexCount, 'inDegree')),
    forEachNeighbor: (vertex, visit) => walk(out, assertVertex(vertex, vertexCount, 'forEachNeighbor'), visit),
    forEachPredecessor: (vertex, visit) => walk(into, assertVertex(vertex, vertexCount, 'forEachPredecessor'), visit),
    neighbors: (vertex) => {
      assertVertex(vertex, vertexCount, 'neighbors')
      return out.targets.slice(out.starts[vertex], out.ends[vertex])
    },
    edges: () => arenaEdges(out, vertexCount, directed, edgeCount),
    addVertex: () => {
      if (vertexCount === GRAPH_MAX_VERTEX_COUNT) {
        failCapacity('addVertex', `the graph already holds GRAPH_MAX_VERTEX_COUNT (${GRAPH_MAX_VERTEX_COUNT}) vertices`)
      }

      allocate(() => {
        appendVertex(out, vertexCount)

        if (directed) {
          appendVertex(into, vertexCount)
        }
      }, 'addVertex')
      vertexCount += 1
      modifications += 1
      return vertexCount - 1
    },
    addEdge: (from, to, weight) => {
      const label = 'addEdge'
      const stored = assertEdge({ vertexCount, weighted, selfLoops }, from, to, weight !== undefined, weight, label)
      const start = out.starts[from]
      const end = out.ends[from]
      const position = upperBound(out.targets, start, end, to)

      if (!parallelEdges && position > start && out.targets[position - 1] === to) {
        if (out.weights === undefined || out.weights[lowerBound(out.targets, start, end, to)] === stored) {
          return false
        }

        failParallelEdge(from, to, label)
      }

      // Positions are kept relative to the row: a row keeps its contents when it moves or the arena compacts.
      const reverse = directed ? into : from === to ? undefined : out
      const reverseOffset = reverse === undefined ? 0 : rowOffset(reverse, to, from)

      // Room for both rows first, so a refused allocation leaves the graph unchanged.
      allocate(() => {
        reserve(out, from, reverse === out ? to : -1, vertexCount, label)

        if (directed) {
          reserve(into, to, -1, vertexCount, label)
        }
      }, label)
      insert(out, from, position - start, to, stored)

      if (reverse !== undefined) {
        insert(reverse, to, reverseOffset, from, stored)
      }

      edgeCount += 1
      modifications += 1
      return true
    },
    deleteEdge: (from, to) => {
      assertVertex(from, vertexCount, 'deleteEdge')
      assertVertex(to, vertexCount, 'deleteEdge')
      const copies = cut(out, from, to)

      if (copies === 0) {
        return false
      }

      if (directed) {
        cut(into, to, from)
      } else if (from !== to) {
        cut(out, to, from)
      }

      edgeCount -= copies
      modifications += 1
      release(out, vertexCount)

      if (directed) {
        release(into, vertexCount)
      }

      return true
    },
  }

  graphState.attach(graph, {
    reader: () => {
      const captured = modifications
      const { starts, ends } = out
      const reader: RowReader = {
        ranges: { starts, ends },
        targets: out.targets,
        weights: out.weights,
        start: 0,
        end: 0,
        load(vertex) {
          if (modifications !== captured) {
            failModified()
          }

          reader.start = starts[vertex]
          reader.end = ends[vertex]
        },
        check() {
          if (modifications !== captured) {
            failModified()
          }
        },
      }

      return reader
    },
  })

  return Object.freeze(graph)
}

function emptyArena(vertexCount: number, weighted: boolean): RowArena {
  return {
    targets: EMPTY_TARGETS,
    weights: weighted ? EMPTY_WEIGHTS : undefined,
    starts: new Int32Array(vertexCount),
    ends: new Int32Array(vertexCount),
    capacities: new Int32Array(vertexCount),
    used: 0,
    arcs: 0,
  }
}

/** Give vertex `vertex`, the next id, an empty row, doubling the per-vertex arrays when they are full. */
function appendVertex(arena: RowArena, vertex: number): void {
  if (vertex === arena.starts.length) {
    // All three before any is published, so a refused allocation leaves the arena as it was.
    const size = Math.min(Math.max(1, vertex * 2), GRAPH_MAX_VERTEX_COUNT)
    const starts = grownInt32(arena.starts, size)
    const ends = grownInt32(arena.ends, size)
    const capacities = grownInt32(arena.capacities, size)

    arena.starts = starts
    arena.ends = ends
    arena.capacities = capacities
  }

  arena.starts[vertex] = 0
  arena.ends[vertex] = 0
  arena.capacities[vertex] = 0
}

function grownInt32(values: Int32Array, size: number): Int32Array {
  const grown = new Int32Array(size)

  grown.set(values)
  return grown
}

/**
 * Fill the rows in a scope of their own: a closure over `columns` inside the
 * factory would share its context with every member and keep the input
 * columns alive beside the rows.
 */
function fillArenasOrFail(
  shape: GraphShape,
  columns: EdgeColumns,
  out: RowArena,
  into: RowArena,
  operation: string,
): void {
  allocate(() => fillArenas(shape, columns, out, into, operation), operation)
}

/**
 * Fill rows from canonical columns in `O(n + m)`: size every row exactly, lay
 * the rows out back to back in vertex order, then place each arc. Columns
 * arrive ordered by source with `source <= target` when undirected, so every
 * row comes out ascending, as {@link insert} keeps it.
 */
function fillArenas(shape: GraphShape, columns: EdgeColumns, out: RowArena, into: RowArena, operation: string): void {
  const { sources, targets, weights, count } = columns
  const reverse = shape.directed

  for (let index = 0; index < count; index += 1) {
    out.capacities[sources[index]] += 1

    if (reverse) {
      into.capacities[targets[index]] += 1
    } else if (sources[index] !== targets[index]) {
      out.capacities[targets[index]] += 1
    }
  }

  layOut(out, shape.vertexCount, operation)

  if (reverse) {
    layOut(into, shape.vertexCount, operation)
  }

  for (let index = 0; index < count; index += 1) {
    const source = sources[index]
    const target = targets[index]
    const weight = weights === undefined ? 1 : weights[index]

    place(out, source, target, weight)

    if (reverse) {
      place(into, target, source, weight)
    } else if (source !== target) {
      place(out, target, source, weight)
    }
  }
}

/** Turn per-row capacities into back-to-back slots, and allocate the arena at their exact total. */
function layOut(arena: RowArena, vertexCount: number, operation: string): void {
  let used = 0

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    arena.starts[vertex] = used
    arena.ends[vertex] = used
    used += arena.capacities[vertex]
  }

  assertStoredArcs(used, operation)
  arena.targets = new Int32Array(used)

  if (arena.weights !== undefined) {
    arena.weights = new Float64Array(used)
  }

  arena.used = used
  arena.arcs = used
}

function place(arena: RowArena, vertex: number, target: number, weight: number): void {
  const position = arena.ends[vertex]

  arena.targets[position] = target

  if (arena.weights !== undefined) {
    arena.weights[position] = weight
  }

  arena.ends[vertex] = position + 1
}

function rowLength(arena: RowArena, vertex: number): number {
  return arena.ends[vertex] - arena.starts[vertex]
}

/** Where `target` goes in row `vertex`, after any copies of it, counted from the row's start. */
function rowOffset(arena: RowArena, vertex: number, target: number): number {
  const start = arena.starts[vertex]

  return upperBound(arena.targets, start, arena.ends[vertex], target) - start
}

/** The arena positions one more arc in row `vertex` takes: none while its slot has spare capacity. */
function rowRoom(arena: RowArena, vertex: number): number {
  const length = rowLength(arena, vertex)

  return length < arena.capacities[vertex] ? 0 : grownCapacity(length)
}

/** The capacity a full row of `length` arcs moves to. */
function grownCapacity(length: number): number {
  return Math.max(MIN_ROW_CAPACITY, length * 2)
}

/** Whether dead slots and spare capacity have passed half a slot per stored arc and per vertex. */
function wasteful(arena: RowArena, vertexCount: number): boolean {
  return arena.used - arena.arcs > (arena.arcs + vertexCount) / 2 + COMPACTION_SLACK
}

/**
 * Make room past `used` for one more arc in row `first`, and in row `second`
 * unless it is `-1`: compact when the arena is wasteful, or else double it.
 * A compaction leaves both rows full, so it is sized for their moves.
 */
function reserve(arena: RowArena, first: number, second: number, vertexCount: number, operation: string): void {
  const room = rowRoom(arena, first) + (second === -1 ? 0 : rowRoom(arena, second))

  if (arena.used + room <= arena.targets.length) {
    return
  }

  if (wasteful(arena, vertexCount)) {
    const moves = grownCapacity(rowLength(arena, first)) + (second === -1 ? 0 : grownCapacity(rowLength(arena, second)))

    compact(arena, vertexCount, moves, operation)
    return
  }

  const needed = arena.used + room

  assertStoredArcs(needed, operation)
  const size = Math.min(Math.max(needed, arena.targets.length * 2), MAX_STORED_ARCS)
  const targets = new Int32Array(size)

  targets.set(arena.targets.subarray(0, arena.used))

  if (arena.weights !== undefined) {
    const weights = new Float64Array(size)

    weights.set(arena.weights.subarray(0, arena.used))
    arena.weights = weights
  }

  arena.targets = targets
}

/**
 * Compact after a deletion once the arena is wasteful, so a graph that shrinks
 * gives its memory back. Compaction only releases memory, so a runtime that
 * refuses the smaller arrays leaves the rows where they are.
 */
function release(arena: RowArena, vertexCount: number): void {
  if (!wasteful(arena, vertexCount)) {
    return
  }

  try {
    compact(arena, vertexCount, 0, 'deleteEdge')
  } catch (error) {
    if (!(error instanceof RangeError)) {
      throw error
    }
  }
}

/**
 * Rewrite every row back to back in vertex order at its exact length, into
 * fresh arrays sized to the stored arcs plus `slots` and an eighth for growth.
 * `O(n + m)`.
 */
function compact(arena: RowArena, vertexCount: number, slots: number, operation: string): void {
  const needed = arena.arcs + slots

  assertStoredArcs(needed, operation)
  const size = Math.min(needed + (arena.arcs >>> 3), MAX_STORED_ARCS)
  const { targets: oldTargets, weights: oldWeights, starts: oldStarts, ends: oldEnds } = arena
  const targets = new Int32Array(size)
  const weights = oldWeights === undefined ? undefined : new Float64Array(size)
  const starts = new Int32Array(oldStarts.length)
  const ends = new Int32Array(oldEnds.length)
  const capacities = new Int32Array(arena.capacities.length)

  let used = 0

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const start = oldStarts[vertex]
    const length = oldEnds[vertex] - start

    for (let index = 0; index < length; index += 1) {
      targets[used + index] = oldTargets[start + index]
    }

    if (weights !== undefined && oldWeights !== undefined) {
      for (let index = 0; index < length; index += 1) {
        weights[used + index] = oldWeights[start + index]
      }
    }

    starts[vertex] = used
    capacities[vertex] = length
    used += length
    ends[vertex] = used
  }

  arena.targets = targets
  arena.weights = weights
  arena.starts = starts
  arena.ends = ends
  arena.capacities = capacities
  arena.used = used
}

/**
 * Insert one arc at `offset` in row `vertex`, after {@link reserve} made room.
 * A full row grows in place when its slot is last in the arena, and otherwise
 * moves to the end of the arena with doubled capacity.
 */
function insert(arena: RowArena, vertex: number, offset: number, target: number, weight: number): void {
  const { targets, weights } = arena

  let start = arena.starts[vertex]
  const length = arena.ends[vertex] - start
  const capacity = arena.capacities[vertex]

  if (length === capacity) {
    if (start + capacity !== arena.used) {
      const moved = arena.used

      targets.copyWithin(moved, start, start + length)
      weights?.copyWithin(moved, start, start + length)
      start = moved
      arena.starts[vertex] = moved
    }

    const grown = grownCapacity(length)

    arena.capacities[vertex] = grown
    arena.used = start + grown
  }

  const position = start + offset

  targets.copyWithin(position + 1, position, start + length)
  targets[position] = target

  if (weights !== undefined) {
    weights.copyWithin(position + 1, position, start + length)
    weights[position] = weight
  }

  arena.ends[vertex] = start + length + 1
  arena.arcs += 1
}

/** Remove every copy of `target` from row `vertex`, returning how many there were. */
function cut(arena: RowArena, vertex: number, target: number): number {
  const { targets } = arena
  const end = arena.ends[vertex]
  const low = lowerBound(targets, arena.starts[vertex], end, target)
  const high = upperBound(targets, low, end, target)
  const copies = high - low

  if (copies === 0) {
    return 0
  }

  targets.copyWithin(low, high, end)
  arena.weights?.copyWithin(low, high, end)
  arena.ends[vertex] = end - copies
  arena.arcs -= copies
  return copies
}

function arenaEdges(arena: RowArena, vertexCount: number, directed: boolean, edgeCount: number): GraphEdges {
  const { targets, weights, starts, ends } = arena
  const sources = new Int32Array(edgeCount)
  const edgeTargets = new Int32Array(edgeCount)
  const edgeWeights = weights === undefined ? undefined : new Float64Array(edgeCount)

  let edge = 0

  for (let source = 0; source < vertexCount; source += 1) {
    for (let index = starts[source], end = ends[source]; index < end; index += 1) {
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

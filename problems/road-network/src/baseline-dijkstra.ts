import { assertNetworkVertex } from './internal/validation'
import type { RoadNetwork } from './road-network'

/**
 * A directed weighted graph in compressed sparse rows, built by {@link baselineGraph}.
 *
 * Row `vertex` is `targets[offsets[vertex] … offsets[vertex + 1] - 1]`, with
 * matching entries in {@link weights}. Repeated edges stay as separate entries
 * in file order, as they do in the network they came from.
 */
export interface BaselineGraph {
  /** Vertices are `0..vertexCount - 1`, the isolated vertex `0` included. */
  readonly vertexCount: number
  /** Row starts, length `vertexCount + 1`, non-decreasing, ending at the edge count. */
  readonly offsets: Int32Array
  /** Each row's neighbours, in file order. */
  readonly targets: Int32Array
  /** Each row's weights, aligned with {@link targets}. */
  readonly weights: Float64Array
}

/** Where a {@link baselineDijkstra} search starts, and where it may stop. */
export interface BaselineDijkstraOptions {
  /** Start vertices, all at distance `0`. */
  readonly sources: Iterable<number>
  /** Stop once this vertex's distance is final. Only vertices settled by then keep a distance. */
  readonly target?: number
}

/** The baseline's answer, in the same shape `knotkit/graph`'s `dijkstra` returns. */
export interface BaselineDijkstraResult {
  /** The least total weight from the nearest source, or `Infinity` when unreached. */
  readonly distance: Float64Array
  /** The vertex each one was reached from, or `-1` for a source and for an unreached vertex. */
  readonly parent: Int32Array
}

/**
 * Turn a network's edge columns into rows, so a search can be timed without
 * paying for the conversion.
 *
 * Trusts the columns: every source is an in-range vertex, because
 * {@link parseRoadNetwork} rejected anything else. A hand-built network with an
 * out-of-range label would silently lose that edge instead of failing, and the
 * baseline is meant to be the smallest thing that can produce a distance, not a
 * second validator.
 *
 * Two counting passes: the first counts outgoing edges into the slot after
 * each vertex, the second fills each row in file order. Counting one slot high
 * is what lets the prefix sum leave `offsets[vertex]` as that vertex's row
 * start. `O(n + m)` time and `O(n + m)` memory.
 */
export function baselineGraph(network: RoadNetwork): BaselineGraph {
  const { vertexCount, sources, targets, weights } = network
  const edgeCount = sources.length
  const offsets = new Int32Array(vertexCount + 1)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    offsets[sources[edge] + 1] += 1
  }

  for (let vertex = 1; vertex <= vertexCount; vertex += 1) {
    offsets[vertex] += offsets[vertex - 1]
  }

  const cursor = offsets.slice(0, vertexCount)
  const rows = new Int32Array(edgeCount)
  const rowWeights = new Float64Array(edgeCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const slot = cursor[sources[edge]]

    rows[slot] = targets[edge]
    rowWeights[slot] = weights[edge]
    cursor[sources[edge]] = slot + 1
  }

  return Object.freeze({ vertexCount, offsets, targets: rows, weights: rowWeights })
}

/**
 * Dijkstra over a compiled baseline graph, with a binary heap and a
 * decrease-key position table, as the measurement floor for `knotkit/graph`.
 *
 * It shares no algorithm code with the package: the rows, the heap, and the
 * result arrays are local, and {@link baselineGraph} is its own builder. It reads
 * the package's vertex guard for its two arguments, which is input validation
 * rather than search. The benchmark's search rows and the conformance suite
 * both compare against it, so a reader who distrusts the package has something
 * to read instead.
 *
 * Distances match `dijkstra` on every query, and they are exact while every
 * path sum stays within `Number.MAX_SAFE_INTEGER`. Both vendored networks are
 * far inside that bound: New York's longest edge times its vertex count is
 * under `10 ** 10`. A parsed network can still exceed it, since the parser
 * bounds each weight rather than each sum, and past it a sum rounds to the
 * nearest double. Parents need not match:
 * two vertices at equal distance pop from two different heaps in a different
 * order, so a tie can leave either of them as the other's parent. The layout
 * sweep compares parents between `knotkit/graph` layouts, where the package
 * guarantees them, and compares distances against this baseline.
 *
 * `O((n + m) log n)` time, `O(n)` extra memory.
 *
 * @throws {RoadNetworkInvalidInputError} With code `INVALID_VERTEX` when a
 * source or the target is outside the graph.
 *
 * @example
 * ```ts
 * const rows = baselineGraph(network)
 * baselineDijkstra(rows, { sources: [2], target: 3 }).distance[3]
 * ```
 */
export function baselineDijkstra(graph: BaselineGraph, options: BaselineDijkstraOptions): BaselineDijkstraResult {
  const { vertexCount, offsets, targets, weights } = graph

  // Validate the caller's target before standing in `-1` for an omitted one,
  // so an explicit `-1` is rejected rather than read as "no target".
  if (options.target !== undefined) {
    assertNetworkVertex(options.target, vertexCount)
  }

  const target = options.target ?? -1
  const distance = new Float64Array(vertexCount).fill(Infinity)
  const parent = new Int32Array(vertexCount).fill(-1)
  const settled = new Uint8Array(vertexCount)
  // A binary min-heap of vertices ordered by distance, with `heapPosition`
  // holding each queued vertex's index so a shorter route moves it up instead
  // of pushing a second copy.
  const heap = new Int32Array(vertexCount)
  const heapPosition = new Int32Array(vertexCount).fill(-1)

  let heapSize = 0

  function siftUp(start: number): void {
    let index = start
    const vertex = heap[index]

    while (index > 0) {
      const above = (index - 1) >> 1
      const other = heap[above]

      if (distance[other] <= distance[vertex]) {
        break
      }

      heap[index] = other
      heapPosition[other] = index
      index = above
    }

    heap[index] = vertex
    heapPosition[vertex] = index
  }

  function siftDown(start: number): void {
    let index = start
    const vertex = heap[index]

    for (;;) {
      const left = index * 2 + 1

      if (left >= heapSize) {
        break
      }

      const right = left + 1
      const child = right < heapSize && distance[heap[right]] < distance[heap[left]] ? right : left
      const other = heap[child]

      if (distance[other] >= distance[vertex]) {
        break
      }

      heap[index] = other
      heapPosition[other] = index
      index = child
    }

    heap[index] = vertex
    heapPosition[vertex] = index
  }

  function push(vertex: number): void {
    heap[heapSize] = vertex
    heapPosition[vertex] = heapSize
    heapSize += 1
    siftUp(heapSize - 1)
  }

  function pop(): number {
    const vertex = heap[0]

    heapSize -= 1
    heapPosition[vertex] = -1

    if (heapSize > 0) {
      heap[0] = heap[heapSize]
      heapPosition[heap[0]] = 0
      siftDown(0)
    }

    return vertex
  }

  for (const source of options.sources) {
    assertNetworkVertex(source, vertexCount)

    if (distance[source] === 0) {
      continue
    }

    distance[source] = 0
    push(source)
  }

  while (heapSize > 0) {
    const vertex = pop()

    settled[vertex] = 1

    if (vertex === target) {
      break
    }

    const base = distance[vertex]
    const end = offsets[vertex + 1]

    for (let slot = offsets[vertex]; slot < end; slot += 1) {
      const neighbor = targets[slot]

      if (settled[neighbor] === 1) {
        continue
      }

      const candidate = base + weights[slot]

      if (candidate >= distance[neighbor]) {
        continue
      }

      const queued = heapPosition[neighbor] !== -1

      distance[neighbor] = candidate
      parent[neighbor] = vertex

      if (queued) {
        siftUp(heapPosition[neighbor])
      } else {
        push(neighbor)
      }
    }
  }

  if (target !== -1) {
    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      if (settled[vertex] === 1) {
        continue
      }

      distance[vertex] = Infinity
      parent[vertex] = -1
    }
  }

  return { distance, parent }
}

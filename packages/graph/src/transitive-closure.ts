import type { Adjacency } from './graph'
import { type RowReader, viewOf } from './internal/storage'
import { allocate, assertMatrixBytes, assertVertex, matrixBytes } from './internal/validation'

/** Which vertices each vertex reaches, one bit per pair. */
export interface TransitiveClosureResult {
  /** 32-bit words per row: `Math.ceil(vertexCount / 32)`. */
  readonly rowWords: number
  /**
   * Row-major bit matrix: bit `to & 31` of `rows[from * rowWords + (to >>> 5)]` is set when a walk of one or more
   * edges leads from `from` to `to`. Bits past the last vertex of a row stay clear.
   */
  readonly rows: Uint32Array
}

/**
 * Compute which vertices each vertex reaches by a walk of one or more edges.
 * `O(n + m + (k + n) · n / 32)` time, where `k` is the number of distinct
 * pairs of strongly connected components an edge joins, and `4n⌈n / 32⌉`
 * bytes for the result plus `O(n + m)` while it runs.
 *
 * A vertex reaches itself only along a cycle: a self-loop, a directed cycle
 * through it, or on an undirected graph any edge it has, walked there and
 * back. Weights and parallel copies do not change the answer. Read one pair
 * with {@link reaches}, or a vertex's whole row from `rows`.
 *
 * Tarjan's strongly connected components algorithm finishes a component after
 * every component it reaches, which lets each row merge finished rows.
 *
 * @throws {GraphInvalidInputError} With code `MAX_CAPACITY_EXCEEDED` when `4n⌈n / 32⌉` bytes would pass
 * `GRAPH_MAX_MATRIX_BYTES` or the runtime refuses the allocation; or, from a hand-written `adjacency`,
 * `INVALID_VERTEX` or `INVALID_WEIGHT` for a neighbor or weight it reports, and `INVALID_VERTEX_COUNT` or
 * `INVALID_FLAG` when it misstates its shape.
 *
 * @example
 * ```ts
 * const closure = transitiveClosure(dependencies)
 * reaches(closure, task, prerequisite) // true when task depends on prerequisite, directly or not
 * ```
 */
export function transitiveClosure(adjacency: Adjacency): TransitiveClosureResult {
  const operation = 'transitiveClosure'
  const { vertexCount, reader } = viewOf(adjacency, operation)
  const rowWords = Math.ceil(vertexCount / 32)

  assertMatrixBytes(matrixBytes(vertexCount, false), operation)
  const rows = allocate(() => new Uint32Array(vertexCount * rowWords), operation)
  const { offsets, arcs } = packedRows(reader, vertexCount, operation)
  const discovered = new Int32Array(vertexCount).fill(-1)
  const low = new Int32Array(vertexCount)
  const component = new Int32Array(vertexCount).fill(-1)
  const merged = new Int32Array(vertexCount).fill(-1)
  const open = new Int32Array(vertexCount)
  const walk = new Int32Array(vertexCount)
  const cursor = new Int32Array(vertexCount)

  let discoveries = 0
  let openCount = 0

  for (let root = 0; root < vertexCount; root += 1) {
    if (discovered[root] !== -1) {
      continue
    }

    discovered[root] = low[root] = discoveries
    discoveries += 1
    open[openCount] = root
    openCount += 1
    walk[0] = root
    cursor[0] = offsets[root]

    for (let depth = 1; depth > 0;) {
      const vertex = walk[depth - 1]
      const position = cursor[depth - 1]

      if (position < offsets[vertex + 1]) {
        const next = arcs[position]

        cursor[depth - 1] = position + 1

        if (discovered[next] === -1) {
          discovered[next] = low[next] = discoveries
          discoveries += 1
          open[openCount] = next
          openCount += 1
          walk[depth] = next
          cursor[depth] = offsets[next]
          depth += 1
        } else if (component[next] === -1 && discovered[next] < low[vertex]) {
          low[vertex] = discovered[next]
        }

        continue
      }

      depth -= 1

      if (depth > 0 && low[vertex] < low[walk[depth - 1]]) {
        low[walk[depth - 1]] = low[vertex]
      }

      if (low[vertex] !== discovered[vertex]) {
        continue
      }

      let first = openCount - 1

      while (open[first] !== vertex) {
        first -= 1
      }

      for (let index = first; index < openCount; index += 1) {
        component[open[index]] = vertex
      }

      const row = vertex * rowWords

      for (let index = first; index < openCount; index += 1) {
        const member = open[index]

        for (let arc = offsets[member]; arc < offsets[member + 1]; arc += 1) {
          const target = arcs[arc]
          const entered = component[target]

          rows[row + (target >>> 5)] |= 1 << (target & 31)

          if (entered !== vertex && merged[entered] !== vertex) {
            merged[entered] = vertex

            for (let word = 0, from = entered * rowWords; word < rowWords; word += 1) {
              rows[row + word] |= rows[from + word]
            }
          }
        }
      }

      for (let index = first; index < openCount; index += 1) {
        const member = open[index]

        if (member !== vertex) {
          rows.copyWithin(member * rowWords, row, row + rowWords)
        }
      }

      openCount = first
    }
  }

  return { rowWords, rows }
}

/** Every row copied back to back, since a reader's row is only valid until its next `load`. */
function packedRows(
  reader: RowReader,
  vertexCount: number,
  operation: string,
): { readonly offsets: Int32Array; readonly arcs: Int32Array } {
  const offsets = new Int32Array(vertexCount + 1)

  let arcs = new Int32Array(Math.max(16, vertexCount))

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    reader.load(vertex)
    const { targets, start, end } = reader
    const base = offsets[vertex]
    const next = base + end - start

    if (next > arcs.length) {
      const grown = allocate(() => new Int32Array(Math.max(arcs.length * 2, next)), operation)

      grown.set(arcs)
      arcs = grown
    }

    arcs.set(targets.subarray(start, end), base)
    offsets[vertex + 1] = next
  }

  return { offsets, arcs }
}

/**
 * Whether a walk of one or more edges leads from `from` to `to` in a
 * {@link transitiveClosure} result. `O(1)`.
 *
 * @throws {GraphInvalidInputError} With code `INVALID_VERTEX` when `from` or `to` is outside the closure.
 *
 * @example
 * ```ts
 * reaches(transitiveClosure(graph), 0, 5) // true when 5 is reachable from 0
 * ```
 */
export function reaches(closure: TransitiveClosureResult, from: number, to: number): boolean {
  const { rowWords, rows } = closure
  const vertexCount = rowWords === 0 ? 0 : rows.length / rowWords

  assertVertex(from, vertexCount, 'reaches')
  assertVertex(to, vertexCount, 'reaches')

  return ((rows[from * rowWords + (to >>> 5)] >>> (to & 31)) & 1) === 1
}

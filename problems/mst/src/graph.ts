import { MstParseError } from './errors'
import { integerScanner } from './internal/parse'

/**
 * An undirected weighted graph over the dense vertex range `0..vertexCount - 1`,
 * carrying two views of the same edges.
 *
 * The **CSR adjacency view** (`offsets`, `targets`, `weights`) is what Prim
 * walks: the neighbours of `u` occupy `targets[offsets[u] … offsets[u + 1])`
 * with matching entries in `weights`. Every undirected edge is stored from
 * both endpoints, so `offsets[vertexCount] === 2 * edgeCount` and a self-loop
 * contributes two entries at the same vertex.
 *
 * The **edge-list view** (`edgeU`, `edgeV`, `edgeW`) is what Kruskal sorts:
 * one entry per input edge, in file order.
 *
 * CSR rather than an adjacency matrix because the vendored graphs are sparse
 * (`m ≈ 1.33n`). For the largest graph (`n = 100,000`, `m = 133,127`) that is
 * the difference between a 40 GB matrix and about 4 MB of typed arrays. A
 * matrix's only advantage, `O(1)` "is there an edge (u, v)?" lookup, goes
 * unused here. Prim iterates a vertex's whole row and Kruskal iterates the
 * whole edge list.
 *
 * Both views are built in a single parse so no solver pays for a
 * representation conversion inside a timed region, and so both families
 * measure against byte-identical input. The value is immutable. It is data,
 * not a stateful structure, so it is a plain interface rather than a factory
 * result. Weights are `Int32Array` because the dataset contract is signed
 * integer weights: accumulation stays exact against the vendored expected
 * totals, and the array costs half of what `Float64Array` would.
 *
 * Self-loops and parallel edges are preserved rather than filtered. Both occur
 * in the vendored data and the expected weights were computed with them
 * present. The solvers reject them structurally (a self-loop never leaves its
 * component, the heavier parallel edge never unites two components) rather
 * than through a deduplication pass.
 */
export interface Graph {
  /** Number of vertices. Vertices are the dense range `0..vertexCount - 1`. */
  readonly vertexCount: number
  /** Number of undirected edges, counting parallel edges and self-loops individually. */
  readonly edgeCount: number
  /** CSR row offsets, length `vertexCount + 1`, non-decreasing, ending at `2 * edgeCount`. */
  readonly offsets: Int32Array
  /** CSR neighbour ids, length `2 * edgeCount`. */
  readonly targets: Int32Array
  /** CSR edge weights, length `2 * edgeCount`, aligned with {@link targets}. */
  readonly weights: Int32Array
  /** First endpoint of each edge, length `edgeCount`, in file order. */
  readonly edgeU: Int32Array
  /** Second endpoint of each edge, length `edgeCount`, in file order. */
  readonly edgeV: Int32Array
  /** Weight of each edge, length `edgeCount`, in file order. */
  readonly edgeW: Int32Array
}

const INT32_MIN = -2_147_483_648
const INT32_MAX = 2_147_483_647

/**
 * Parse the `algorithms-hw1` graph format into a {@link Graph}.
 *
 * The format is an `n m` header followed by `m` lines of `u v w`, where `u`
 * and `v` are 1-based vertex ids and `w` is a signed integer weight. Vertices
 * are normalized to 0-based indices here, which is what both the CSR offsets
 * and `indexedDisjointSet` require. Tokens are whitespace-separated, so
 * `\r\n` endings, trailing newlines, and repeated spaces parse identically.
 *
 * Tokens after the `m`-th edge are ignored: the header is authoritative about
 * how much of the file describes the graph.
 *
 * Runs in O(n + m) time and allocates O(n + m) typed-array storage, in two
 * passes: one to read edges and count degrees, one to fill the CSR arrays
 * behind a prefix sum.
 *
 * @throws {MstParseError} With code `PARSE_ERROR` when the header is negative
 * or non-integer, when the file supplies fewer than `m` edges, when a vertex
 * id falls outside `1..n`, or when a weight is not an `Int32Array`-representable
 * integer.
 */
export function parseGraph(text: string): Graph {
  const scanner = integerScanner(text)
  const vertexCount = scanner.next()
  const edgeCount = scanner.next()

  if (vertexCount < 0) {
    throw new MstParseError('PARSE_ERROR', `Vertex count must not be negative, found ${vertexCount}`)
  }

  if (edgeCount < 0) {
    throw new MstParseError('PARSE_ERROR', `Edge count must not be negative, found ${edgeCount}`)
  }

  const edgeU = new Int32Array(edgeCount)
  const edgeV = new Int32Array(edgeCount)
  const edgeW = new Int32Array(edgeCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const u = scanner.next()
    const v = scanner.next()
    const weight = scanner.next()

    if (u < 1 || u > vertexCount) {
      throw new MstParseError('PARSE_ERROR', `Vertex ${u} on line ${scanner.line} is outside 1..${vertexCount}`)
    }

    if (v < 1 || v > vertexCount) {
      throw new MstParseError('PARSE_ERROR', `Vertex ${v} on line ${scanner.line} is outside 1..${vertexCount}`)
    }

    if (weight < INT32_MIN || weight > INT32_MAX) {
      throw new MstParseError('PARSE_ERROR', `Weight ${weight} on line ${scanner.line} is outside the Int32 range`)
    }

    edgeU[edge] = u - 1
    edgeV[edge] = v - 1
    edgeW[edge] = weight
  }

  return graphFromEdges(vertexCount, edgeU, edgeV, edgeW)
}

/**
 * Build both views over an edge list whose endpoints already lie in
 * `0..vertexCount - 1`, in O(n + m): count degrees one slot to the right,
 * prefix-sum them into row starts, then place each edge in both rows.
 */
export function graphFromEdges(vertexCount: number, edgeU: Int32Array, edgeV: Int32Array, edgeW: Int32Array): Graph {
  const edgeCount = edgeU.length
  const offsets = new Int32Array(vertexCount + 1)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    offsets[edgeU[edge] + 1] += 1
    offsets[edgeV[edge] + 1] += 1
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    offsets[vertex + 1] += offsets[vertex]
  }

  const targets = new Int32Array(2 * edgeCount)
  const weights = new Int32Array(2 * edgeCount)
  // Write cursors, one per vertex, starting at that vertex's row start.
  const cursors = offsets.slice(0, vertexCount)

  // Second pass: place each edge in both endpoints' rows.
  for (let edge = 0; edge < edgeCount; edge += 1) {
    const u = edgeU[edge]
    const v = edgeV[edge]
    const weight = edgeW[edge]
    const uSlot = cursors[u]

    cursors[u] = uSlot + 1
    targets[uSlot] = v
    weights[uSlot] = weight

    const vSlot = cursors[v]

    cursors[v] = vSlot + 1
    targets[vSlot] = u
    weights[vSlot] = weight
  }

  return { vertexCount, edgeCount, offsets, targets, weights, edgeU, edgeV, edgeW }
}

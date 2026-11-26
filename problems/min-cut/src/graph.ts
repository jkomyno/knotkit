import { MinCutParseError } from './errors'
import { assertVertexCount, invalidGraph } from './internal/validation'

const INTEGER_TOKEN = /^[+-]?\d+$/

/**
 * An undirected, unweighted multigraph over the dense range
 * `0..vertexCount - 1`.
 *
 * Each edge occupies the same index in {@link edgeU} and {@link edgeV}.
 * Parallel edges remain separate entries because every copy contributes one
 * to a cut and must have its own chance of being selected by contraction.
 * Self-loops are rejected at construction because they can never cross a cut.
 *
 * Graph construction copies the caller's edges, and the solvers only read the
 * arrays. The graph object itself is frozen so its views cannot be replaced.
 */
export interface Graph {
  /** Number of vertices. */
  readonly vertexCount: number
  /** Number of undirected edges, counting parallel edges separately. */
  readonly edgeCount: number
  /** First endpoint of each edge. */
  readonly edgeU: Int32Array
  /** Second endpoint of each edge. */
  readonly edgeV: Int32Array
}

/**
 * Build a graph from 0-based edge pairs.
 *
 * Vertices are declared by `vertexCount`, including isolated vertices, so the
 * label set is always dense even when some labels do not appear in an edge.
 * Connectivity and the two-vertex minimum required by the solvers are checked
 * when an algorithm runs, because those are solver preconditions rather than
 * graph invariants: a disconnected graph is still a graph.
 *
 * Runs in `O(m)` time and allocates `O(m)` typed-array storage. `edges` is
 * consumed once and copied, so a caller's array can be reused or mutated
 * afterwards without affecting the graph.
 *
 * @throws {MinCutInvalidInputError} With code `INVALID_GRAPH` when
 * `vertexCount` is not a safe integer in `0..2^31 - 1`, when an endpoint is
 * not a safe integer in `0..vertexCount - 1`, or when an edge is a self-loop.
 */
export function graphFromEdges(vertexCount: number, edges: Iterable<readonly [number, number]>): Graph {
  assertVertexCount(vertexCount)

  const endpointsU: number[] = []
  const endpointsV: number[] = []

  let edgeIndex = 0

  for (const edge of edges) {
    const u = edge[0]
    const v = edge[1]

    if (!Number.isSafeInteger(u) || u < 0 || u >= vertexCount) {
      invalidGraph(`Edge ${edgeIndex} has endpoint ${String(u)} outside 0..${vertexCount - 1}`)
    }

    if (!Number.isSafeInteger(v) || v < 0 || v >= vertexCount) {
      invalidGraph(`Edge ${edgeIndex} has endpoint ${String(v)} outside 0..${vertexCount - 1}`)
    }

    if (u === v) {
      invalidGraph(`Edge ${edgeIndex} is a self-loop at vertex ${u}`)
    }

    endpointsU.push(u)
    endpointsV.push(v)
    edgeIndex += 1
  }

  return Object.freeze({
    vertexCount,
    edgeCount: endpointsU.length,
    edgeU: Int32Array.from(endpointsU),
    edgeV: Int32Array.from(endpointsV),
  })
}

function parseVertex(token: string, line: number): number {
  if (!INTEGER_TOKEN.test(token)) {
    throw new MinCutParseError('PARSE_ERROR', `Expected an integer on line ${line}, found "${token}"`)
  }

  const value = Number(token)

  if (!Number.isSafeInteger(value)) {
    throw new MinCutParseError('PARSE_ERROR', `Integer on line ${line} exceeds the safe integer range`)
  }

  return value
}

/**
 * Parse the pinned `algorithms-hw3` symmetric adjacency-list format.
 *
 * Every non-empty line starts with a 1-based vertex label followed by its
 * neighbours. There is exactly one row for every label in `1..n`. An
 * undirected edge must occur with the same multiplicity in both directions;
 * one copy is stored for every matched pair. Row order and neighbour order do
 * not affect the resulting graph.
 *
 * Tokenizes by splitting lines and whitespace rather than scanning character
 * codes the way `problem-mst` does: the largest vendored graph here is 200
 * rows and about 21 000 tokens, so tokenizer allocation never reaches a
 * timed region. Runs in `O(n + m)` time and allocates `O(n + m)` storage.
 *
 * @throws {MinCutParseError} With code `PARSE_ERROR` for malformed tokens,
 * duplicate or non-dense labels, out-of-range neighbours, self-loops, or
 * asymmetric edge multiplicities.
 */
export function parseGraph(text: string): Graph {
  const rows = text
    .split(/\r?\n/)
    .map((source, index) => ({ source: source.trim(), line: index + 1 }))
    .filter(({ source }) => source.length > 0)

  if (rows.length === 0) {
    throw new MinCutParseError('PARSE_ERROR', 'Expected at least one adjacency-list row')
  }

  const vertexCount = rows.length
  const adjacency: Array<Map<number, number> | undefined> = Array.from({ length: vertexCount })

  for (const { source, line } of rows) {
    const tokens = source.split(/\s+/)
    const head = parseVertex(tokens[0], line)

    if (head < 1 || head > vertexCount) {
      throw new MinCutParseError(
        'PARSE_ERROR',
        `Vertex label ${head} on line ${line} is outside the dense range 1..${vertexCount}`,
      )
    }

    if (adjacency[head - 1] !== undefined) {
      throw new MinCutParseError('PARSE_ERROR', `Vertex label ${head} appears more than once`)
    }

    const neighbours = new Map<number, number>()

    for (const token of tokens.slice(1)) {
      const neighbour = parseVertex(token, line)

      if (neighbour < 1 || neighbour > vertexCount) {
        throw new MinCutParseError('PARSE_ERROR', `Neighbour ${neighbour} on line ${line} is outside 1..${vertexCount}`)
      }

      if (neighbour === head) {
        throw new MinCutParseError('PARSE_ERROR', `Self-loop at vertex ${head} on line ${line} is not supported`)
      }

      const normalized = neighbour - 1

      neighbours.set(normalized, (neighbours.get(normalized) ?? 0) + 1)
    }

    adjacency[head - 1] = neighbours
  }

  const edges: Array<readonly [number, number]> = []

  for (let u = 0; u < vertexCount; u += 1) {
    const neighbours = adjacency[u]

    if (neighbours === undefined) {
      throw new MinCutParseError('PARSE_ERROR', `Missing adjacency-list row for vertex ${u + 1}`)
    }

    for (const [v, multiplicity] of neighbours) {
      const reverseMultiplicity = adjacency[v]?.get(u) ?? 0

      if (multiplicity !== reverseMultiplicity) {
        throw new MinCutParseError(
          'PARSE_ERROR',
          `Edge ${u + 1}-${v + 1} appears ${multiplicity} time(s) forward and ${reverseMultiplicity} time(s) backward`,
        )
      }

      if (u < v) {
        for (let copy = 0; copy < multiplicity; copy += 1) {
          edges.push([u, v])
        }
      }
    }
  }

  return graphFromEdges(vertexCount, edges)
}

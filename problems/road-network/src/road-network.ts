import { GRAPH_MAX_VERTEX_COUNT, type GraphEdges } from 'knotkit/graph'

import { RoadNetworkParseError } from './errors'
import { dimacsScanner } from './internal/parse'

/**
 * The largest vertex total a header may declare: `knotkit/graph` caps a vertex
 * count at {@link GRAPH_MAX_VERTEX_COUNT}, and a network's `vertexCount` is the
 * header's total plus the isolated vertex `0`.
 */
const MAX_VERTEX_TOTAL: number = GRAPH_MAX_VERTEX_COUNT - 1

const CHAR_A = 97
const CHAR_P = 112

/**
 * The fewest characters one edge record takes, `a 1 2 0` plus the line break
 * that separates it from the next record. The last record may omit its line
 * break, which is why the bound below adds one character back.
 */
const MIN_EDGE_RECORD_LENGTH = 8

/**
 * Validate one edge endpoint against the file's labels `1..vertexTotal`.
 *
 * @throws {RoadNetworkParseError} With code `PARSE_ERROR` when `label` is
 * outside that range.
 */
function assertEndpoint(label: number, vertexTotal: number, line: number): void {
  if (label < 1 || label > vertexTotal) {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Edge endpoint ${label} on line ${line} is outside 1..${vertexTotal}`,
    )
  }
}

/**
 * A directed, weighted road network as the three edge columns a
 * `knotkit/graph` factory accepts, plus its vertex count.
 *
 * Vertices are the DIMACS labels, kept as they are: vertex `n` of the file is
 * vertex `n` here, and vertex `0` is isolated. Passing `vertexCount` as `n + 1`
 * is what makes the file's 1-based ids usable directly as `sources` and
 * `target`, with no subtraction at a call site and no off-by-one to get wrong.
 *
 * Edges stay in file order, and repeated pairs stay as separate entries,
 * because both vendored networks contain them: 11 in Rome and 3 746 in New
 * York. Weights are the file's integers, unscaled: Rome's header declares them
 * physical distances in metres, and New York's header names no unit. Every
 * value is a non-negative safe integer, which a `Float64Array` holds exactly.
 *
 * This is data, not a stateful structure, so it is a plain frozen interface
 * rather than a factory result. It satisfies {@link GraphEdges}, so a caller
 * hands it straight to a factory as `edges`.
 */
export interface RoadNetwork extends GraphEdges {
  /** Vertices are `0..vertexCount - 1`. Vertex `0` is isolated, so the file's `1..n` labels map onto `1..n`. */
  readonly vertexCount: number
  /** Edge weights in the file's units, one per edge, aligned with {@link sources} and {@link targets}. */
  readonly weights: Float64Array
}

/**
 * Parse a DIMACS shortest-path `.gr` file into a {@link RoadNetwork}.
 *
 * The format is `c` comment lines, one `p sp n m` header, then `m` lines of
 * `a u v w` where `u` and `v` are 1-based vertex labels and `w` is the edge
 * weight. Comment lines and blank lines may appear anywhere. The text must
 * describe exactly the `m` edges the header declares: a short list is a
 * truncated file, and a long one is a file the header misdescribes, so both
 * are rejected rather than silently truncated to the header. Runs in `O(n + m)`
 * time and allocates `O(n + m)` typed-array storage in one pass, because the
 * header gives the edge count before the first edge is read.
 *
 * @throws {RoadNetworkParseError} With code `PARSE_ERROR` when the text is
 * empty, when a header is missing, repeated, out of order, or declares a
 * negative or unrepresentable count, when an edge line is not three integers,
 * when an endpoint is outside `1..n`, when an edge is a self-loop, when the
 * edge list is shorter than the header declares, or when the header claims
 * more edges than the text after it has characters to describe; with code
 * `NEGATIVE_WEIGHT` for a negative weight.
 */
export function parseRoadNetwork(text: string): RoadNetwork {
  const scanner = dimacsScanner(text)

  if (!scanner.nextLine()) {
    throw new RoadNetworkParseError('PARSE_ERROR', 'Expected a "p sp n m" header, found no lines')
  }

  const headerKeyword = scanner.keyword

  if (headerKeyword !== CHAR_P) {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Expected a "p sp n m" header on line ${scanner.line}, found "${String.fromCharCode(headerKeyword)}"`,
    )
  }

  const format = scanner.nextWord()

  if (format !== 'sp') {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Expected the shortest-path format "sp" on line ${scanner.line}, found "${format}"`,
    )
  }

  const vertexTotal = scanner.nextInteger()
  const declaredEdgeCount = scanner.nextInteger()

  scanner.expectLineEnd()

  if (vertexTotal < 0) {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Header on line ${scanner.line} declares ${vertexTotal} vertices; a count cannot be negative`,
    )
  }

  if (vertexTotal > MAX_VERTEX_TOTAL) {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Header on line ${scanner.line} declares ${vertexTotal} vertices; a graph addresses at most ${MAX_VERTEX_TOTAL}`,
    )
  }

  if (declaredEdgeCount < 0) {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Header on line ${scanner.line} declares ${declaredEdgeCount} edges; a count cannot be negative`,
    )
  }

  // Each edge record takes at least `MIN_EDGE_RECORD_LENGTH` characters of the
  // text after the header, the last one a line break short, so a header
  // claiming more edges than that text can hold cannot be satisfied. Rejecting
  // it here bounds the allocation below by the input's own size instead of by a
  // number the input asserts.
  const remainingLength = scanner.remainingLength
  const maxEdgeCount = Math.floor((remainingLength + 1) / MIN_EDGE_RECORD_LENGTH)

  if (declaredEdgeCount > maxEdgeCount) {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Header on line ${scanner.line} declares ${declaredEdgeCount} edges, more than the ${remainingLength} characters after the header can describe`,
    )
  }

  const sources = new Int32Array(declaredEdgeCount)
  const targets = new Int32Array(declaredEdgeCount)
  const weights = new Float64Array(declaredEdgeCount)

  let edgeCount = 0

  while (scanner.nextLine()) {
    const line = scanner.line
    const keyword = scanner.keyword

    if (keyword !== CHAR_A) {
      throw new RoadNetworkParseError(
        'PARSE_ERROR',
        `Expected an "a u v w" edge line on line ${line}, found "${String.fromCharCode(keyword)}"`,
      )
    }

    const source = scanner.nextInteger()
    const target = scanner.nextInteger()
    const weight = scanner.nextInteger()

    scanner.expectLineEnd()

    assertEndpoint(source, vertexTotal, line)
    assertEndpoint(target, vertexTotal, line)

    if (source === target) {
      throw new RoadNetworkParseError(
        'PARSE_ERROR',
        `Edge endpoint ${source} on line ${line} is a self-loop, which a road segment cannot be`,
      )
    }

    if (weight < 0) {
      throw new RoadNetworkParseError(
        'NEGATIVE_WEIGHT',
        `Edge weight ${weight} on line ${line} is negative; this problem computes shortest paths with Dijkstra`,
      )
    }

    if (edgeCount >= declaredEdgeCount) {
      throw new RoadNetworkParseError(
        'PARSE_ERROR',
        `Edge on line ${line} is one past the ${declaredEdgeCount} edges the header declares`,
      )
    }

    sources[edgeCount] = source
    targets[edgeCount] = target
    weights[edgeCount] = weight
    edgeCount += 1
  }

  if (edgeCount !== declaredEdgeCount) {
    throw new RoadNetworkParseError(
      'PARSE_ERROR',
      `Header declares ${declaredEdgeCount} edges, and the text describes ${edgeCount}`,
    )
  }

  return Object.freeze({ vertexCount: vertexTotal + 1, sources, targets, weights })
}

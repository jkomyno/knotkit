import {
  assertDecodeBudget,
  chooseIntegerWidth,
  deserializeEnvelope,
  type IntegerWidth,
  mapWireSerializationError,
  readIntegerRun,
  rejectSection,
  requireSection,
  serializeEnvelope,
  type WireSerializationCodeMap,
  wireFailureFactories,
  writeIntegerRun,
  writeSemver,
} from '@knotkit/wire'

import { buildAdjacencyList } from './adjacency-list-graph'
import { buildAdjacencyMatrix } from './adjacency-matrix-graph'
import { buildCompressedSparseRow } from './compressed-sparse-row-graph'
import { type GraphInvalidInputErrorCode, GraphInvalidInputError, GraphParseError } from './errors'
import { GRAPH_MAX_MATRIX_BYTES, type Graph, type GraphKind } from './graph'
import type { EdgeColumns } from './internal/edge-input'
import { graphState } from './internal/storage'
import { failForeign, type GraphShape, matrixBytes } from './internal/validation'
import { GRAPH_PACKAGE_VERSION } from './version'

/** Envelope magic: `K K G R`. */
const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x47, 0x52)

/** Version of the package payload this release writes and reads. */
const PAYLOAD_VERSION = 1

/** Bytes of the package header: kind tag, flag bits, then the producer version. */
const HEADER_BYTES = 8

/** Flag bits in the second header byte. */
const DIRECTED = 1
const WEIGHTED = 2
const PARALLEL_EDGES = 4
const SELF_LOOPS = 8
const KNOWN_FLAGS = DIRECTED | WEIGHTED | PARALLEL_EDGES | SELF_LOOPS

/** Section tags, in write order. */
const COUNT_SECTION = 1
const SOURCE_SECTION = 2
const TARGET_SECTION = 3
const WEIGHT_SECTION = 4

/** The count section: vertex count and edge count as 32-bit fields, then the two integer-run widths. */
const COUNT_BYTES = 10

const KIND_TAGS: Readonly<Record<GraphKind, number>> = Object.freeze({
  'adjacency-list': 1,
  'compressed-sparse-row': 2,
  'adjacency-matrix': 3,
})

const KIND_BY_TAG: ReadonlyMap<number, GraphKind> = new Map(
  (Object.keys(KIND_TAGS) as GraphKind[]).map((kind) => [KIND_TAGS[kind], kind]),
)

/**
 * The private builder behind each public factory. The decoder has already
 * checked every rule the factory would, and owns the columns it built, so it
 * hands them over without the factory's staging and ordering copies.
 */
const BUILDERS: {
  readonly [Kind in GraphKind]: (shape: GraphShape, columns: EdgeColumns, operation: string) => Graph
} = Object.freeze({
  'compressed-sparse-row': buildCompressedSparseRow,
  'adjacency-list': buildAdjacencyList,
  'adjacency-matrix': buildAdjacencyMatrix,
})

/**
 * The largest vertex count a decoder will allocate for, and the largest a
 * serializer will write: `2 ** 24`.
 *
 * Enforced in both directions on purpose. Every layout allocates per vertex, so
 * without it a payload of a few dozen bytes could claim two billion vertices
 * and make the decoder allocate gigabytes; and an encoder could write bytes its
 * own decoder refuses. Edge storage needs no separate budget, because every
 * edge occupies bytes in the payload.
 */
export const GRAPH_MAX_DECODE_VERTICES: number = 2 ** 24

/** Optional behavior for binary graph serialization. */
export interface SerializeGraphOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

const wireFailures = wireFailureFactories((code, detail) => new GraphParseError(code, detail))

const serializationCodes: WireSerializationCodeMap<GraphInvalidInputErrorCode> = {
  // Graph serialization has no element codec, so the two codec codes cannot
  // arise; they are mapped so the translation stays exhaustive over wire's list.
  INVALID_ARGUMENT: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_STRING: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_CODEC_RESULT: 'SERIALIZATION_LIMIT_EXCEEDED',
  NON_INJECTIVE_CODEC: 'SERIALIZATION_LIMIT_EXCEEDED',
}

/**
 * Serialize a graph into canonical binary bytes that restore the same layout.
 *
 * The payload is the graph's `edges()` columns: sources delta-coded, targets at
 * the smallest width that holds a vertex, and weights as little-endian
 * `float64`, inside a `@knotkit/wire` envelope whose header carries the kind,
 * the four flags, and the producer version. Two graphs serialize to equal
 * bytes when they have the same kind, vertex count, flags, and `edges()`, and
 * are written by the same package version with the same `integrity` setting.
 *
 * @throws {GraphInvalidInputError} With code `FOREIGN_GRAPH` when `graph` was not produced by this package, or
 * `SERIALIZATION_LIMIT_EXCEEDED` when it has more than {@link GRAPH_MAX_DECODE_VERTICES} vertices.
 */
export function serializeGraph(graph: Graph, options?: SerializeGraphOptions): Uint8Array {
  if (graphState.stateOf(graph) === undefined) {
    failForeign('serializeGraph')
  }

  const vertexCount = graph.vertexCount
  if (vertexCount > GRAPH_MAX_DECODE_VERTICES) {
    throw new GraphInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      `serializeGraph cannot write ${vertexCount} vertices; the decode budget is ${GRAPH_MAX_DECODE_VERTICES}`,
    )
  }

  const { sources, targets, weights } = graph.edges()
  const edgeCount = sources.length
  const deltas: number[] = Array.from({ length: edgeCount }, () => 0)
  let largestDelta = 0
  for (let index = 0; index < edgeCount; index += 1) {
    deltas[index] = sources[index] - (index === 0 ? 0 : sources[index - 1])
    largestDelta = Math.max(largestDelta, deltas[index])
  }

  const flags =
    (graph.directed ? DIRECTED : 0) |
    (graph.weighted ? WEIGHTED : 0) |
    (graph.parallelEdges ? PARALLEL_EDGES : 0) |
    (graph.selfLoops ? SELF_LOOPS : 0)

  return mapSerializationError(() => {
    const sourceWidth = chooseIntegerWidth(largestDelta)
    const targetWidth = chooseIntegerWidth(Math.max(vertexCount - 1, 0))
    const counts = new Uint8Array(COUNT_BYTES)
    const countView = new DataView(counts.buffer)
    countView.setUint32(0, vertexCount, true)
    countView.setUint32(4, edgeCount, true)
    counts[8] = sourceWidth
    counts[9] = targetWidth

    const header = new Uint8Array(HEADER_BYTES)
    header[0] = KIND_TAGS[graph.kind]
    header[1] = flags
    writeSemver(new DataView(header.buffer), 2, GRAPH_PACKAGE_VERSION)

    const sections = [
      { tag: COUNT_SECTION, bytes: counts },
      { tag: SOURCE_SECTION, bytes: writeIntegerRun(deltas, sourceWidth) },
      { tag: TARGET_SECTION, bytes: writeIntegerRun(Array.from(targets), targetWidth) },
    ]
    if (weights !== undefined) {
      const weightBytes = new Uint8Array(edgeCount * 8)
      const weightView = new DataView(weightBytes.buffer)
      for (let index = 0; index < edgeCount; index += 1) {
        weightView.setFloat64(index * 8, weights[index], true)
      }
      sections.push({ tag: WEIGHT_SECTION, bytes: weightBytes })
    }

    return serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: header,
      sections,
      integrity: options?.integrity ?? false,
    })
  })
}

/**
 * Decode bytes written by {@link serializeGraph}, restoring the layout, the
 * flags, the vertex count, and the edges the artifact was serialized from.
 *
 * Every edge is checked before any graph is built: endpoints in range, rows in
 * canonical order, and contents that agree with the declared flags. The
 * checked columns then become the graph's storage directly, without the copy a
 * factory makes of caller input. Allocation is bounded by
 * {@link GRAPH_MAX_DECODE_VERTICES} and by the payload's length.
 *
 * @throws {GraphParseError} With a code from `GRAPH_PARSE_ERROR_CODES` when the payload is malformed, truncated,
 * unsupported, over budget, or internally inconsistent.
 * @throws {GraphInvalidInputError} With code `MAX_CAPACITY_EXCEEDED` when the runtime refuses the graph's storage.
 */
export function deserializeGraph(bytes: Uint8Array): Graph {
  const envelope = deserializeEnvelope(bytes, MAGIC, wireFailures)
  if (envelope.payloadVersion !== PAYLOAD_VERSION) {
    throw new GraphParseError(
      'UNSUPPORTED_PAYLOAD_VERSION',
      `Unsupported graph payload version ${envelope.payloadVersion}`,
    )
  }

  const { kind, flags } = readHeader(envelope.packageHeader)
  const directed = (flags & DIRECTED) !== 0
  const weighted = (flags & WEIGHTED) !== 0
  const parallelEdges = (flags & PARALLEL_EDGES) !== 0
  const selfLoops = (flags & SELF_LOOPS) !== 0
  if (kind === 'adjacency-matrix' && parallelEdges) {
    throw new GraphParseError('INVALID_GRAPH_FLAGS', 'An adjacency-matrix graph artifact cannot declare parallel edges')
  }

  const counts = requireSection(
    envelope.sections,
    COUNT_SECTION,
    wireFailures,
    'Graph artifact needs one count section',
  )
  if (counts.byteLength !== COUNT_BYTES) {
    throw new GraphParseError('INVALID_SECTION_GEOMETRY', `Graph count section must be ${COUNT_BYTES} bytes`)
  }

  const countView = new DataView(counts.buffer, counts.byteOffset, counts.byteLength)
  const vertexCount = countView.getUint32(0, true)
  const edgeCount = countView.getUint32(4, true)
  assertDecodeBudget(vertexCount, GRAPH_MAX_DECODE_VERTICES, wireFailures)
  if (kind === 'adjacency-matrix' && matrixBytes(vertexCount, weighted) > GRAPH_MAX_MATRIX_BYTES) {
    throw new GraphParseError(
      'DECODE_BUDGET_EXCEEDED',
      `An adjacency-matrix graph of ${vertexCount} vertices exceeds GRAPH_MAX_MATRIX_BYTES (${GRAPH_MAX_MATRIX_BYTES})`,
    )
  }

  const deltas = readIntegerRun(
    requireSection(envelope.sections, SOURCE_SECTION, wireFailures, 'Graph artifact needs one source section'),
    readWidth(counts[8]),
    edgeCount,
    wireFailures,
  )
  const targetRun = readIntegerRun(
    requireSection(envelope.sections, TARGET_SECTION, wireFailures, 'Graph artifact needs one target section'),
    readWidth(counts[9]),
    edgeCount,
    wireFailures,
  )

  let weights: Float64Array | undefined
  if (weighted) {
    const weightBytes = requireSection(
      envelope.sections,
      WEIGHT_SECTION,
      wireFailures,
      'Weighted graph artifact needs one weight section',
    )
    if (weightBytes.byteLength !== edgeCount * 8) {
      throw new GraphParseError(
        'INVALID_SECTION_GEOMETRY',
        `Graph weight section must hold ${edgeCount} float64 values`,
      )
    }

    const weightView = new DataView(weightBytes.buffer, weightBytes.byteOffset, weightBytes.byteLength)
    weights = new Float64Array(edgeCount)
    for (let index = 0; index < edgeCount; index += 1) {
      weights[index] = weightView.getFloat64(index * 8, true)
    }
  } else {
    rejectSection(envelope.sections, WEIGHT_SECTION, wireFailures, 'Unweighted graph artifact cannot carry weights')
  }

  const sources = new Int32Array(edgeCount)
  const targets = new Int32Array(edgeCount)
  let source = 0
  for (let index = 0; index < edgeCount; index += 1) {
    source += deltas[index]
    const target = targetRun[index]
    if (source >= vertexCount || target >= vertexCount) {
      throw new GraphParseError(
        'INVALID_EDGE_SEQUENCE',
        `Graph edge ${index} names a vertex outside 0 … ${vertexCount - 1}`,
      )
    }

    if (index > 0 && source === sources[index - 1] && target < targets[index - 1]) {
      throw new GraphParseError('INVALID_EDGE_SEQUENCE', `Graph edge ${index} breaks ascending row order`)
    }

    if (!directed && target < source) {
      throw new GraphParseError(
        'INVALID_EDGE_SEQUENCE',
        `Undirected graph edge ${index} must list its smaller endpoint first`,
      )
    }

    if (weights !== undefined && !Number.isFinite(weights[index])) {
      throw new GraphParseError('INVALID_EDGE_SEQUENCE', `Graph edge ${index} carries a weight that is not finite`)
    }

    if (!selfLoops && source === target) {
      throw new GraphParseError(
        'INVALID_GRAPH_FLAGS',
        `Graph edge ${index} is a self-loop, but the artifact declares none`,
      )
    }

    if (!parallelEdges && index > 0 && source === sources[index - 1] && target === targets[index - 1]) {
      throw new GraphParseError(
        'INVALID_GRAPH_FLAGS',
        `Graph edge ${index} repeats an edge, but the artifact declares none`,
      )
    }

    sources[index] = source
    targets[index] = target
  }

  return BUILDERS[kind](
    { vertexCount, directed, weighted, parallelEdges, selfLoops },
    { sources, targets, weights, count: edgeCount },
    'deserializeGraph',
  )
}

function mapSerializationError<T>(write: () => T): T {
  return mapWireSerializationError(
    serializationCodes,
    (code, detail) => new GraphInvalidInputError(code, detail),
    'graph artifact',
    write,
  )
}

function readHeader(header: Uint8Array): { readonly kind: GraphKind; readonly flags: number } {
  if (header.byteLength !== HEADER_BYTES || (header[1] & ~KNOWN_FLAGS) !== 0) {
    throw new GraphParseError('INVALID_PACKAGE_HEADER', 'Graph artifact header is not eight bytes with known flag bits')
  }

  const kind = KIND_BY_TAG.get(header[0])
  if (kind === undefined) {
    throw new GraphParseError('UNKNOWN_KIND', `Graph artifact declares unknown kind tag ${header[0]}`)
  }

  return { kind, flags: header[1] }
}

function readWidth(value: number): IntegerWidth {
  if (value === 1 || value === 2 || value === 4 || value === 8) {
    return value
  }
  throw new GraphParseError(
    'INVALID_SECTION_GEOMETRY',
    `Graph integer runs must be 1, 2, 4, or 8 bytes wide, received ${value}`,
  )
}

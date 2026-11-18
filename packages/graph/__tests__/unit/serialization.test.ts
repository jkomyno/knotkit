import { serializeEnvelope, writeSemver } from '@knotkit/wire'
import fc from 'fast-check'
import { describe, expect, expectTypeOf, it } from 'vitest'
import {
  GRAPH_MAX_DECODE_VERTICES,
  GRAPH_PACKAGE_VERSION,
  type MutableGraph,
  adjacencyListGraph,
  compressedSparseRowGraph,
  deserializeGraph,
  gridAdjacency,
  type Graph,
  serializeGraph,
} from 'src'
import {
  build,
  captureError,
  factories,
  graphSpecArbitrary,
  invalidInput,
  parseFailure,
  supports,
} from './helpers/harness'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x47, 0x52)

/** Encode `values` as a run of little-endian 32-bit fields. */
function run(values: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4)
  values.forEach((value, index) => new DataView(bytes.buffer).setUint32(index * 4, value, true))
  return bytes
}

/** Craft an artifact from raw parts, so a malformed payload is a value rather than a byte offset. */
function craft(input: {
  readonly kindTag?: number
  readonly flags?: number
  readonly vertexCount: number
  readonly sources: readonly number[]
  readonly targets: readonly number[]
  readonly weights?: readonly number[]
  readonly countBytes?: Uint8Array
  readonly header?: Uint8Array
}): Uint8Array {
  const counts = input.countBytes ?? new Uint8Array(10)
  if (input.countBytes === undefined) {
    const view = new DataView(counts.buffer)
    view.setUint32(0, input.vertexCount, true)
    view.setUint32(4, input.sources.length, true)
    counts[8] = 4
    counts[9] = 4
  }

  const deltas = input.sources.map((source, index) => source - (index === 0 ? 0 : input.sources[index - 1]))
  const header = input.header ?? new Uint8Array(8)
  if (input.header === undefined) {
    header[0] = input.kindTag ?? 2
    header[1] = input.flags ?? 1
    writeSemver(new DataView(header.buffer), 2, GRAPH_PACKAGE_VERSION)
  }

  const sections = [
    { tag: 1, bytes: counts },
    { tag: 2, bytes: run(deltas) },
    { tag: 3, bytes: run(input.targets) },
  ]
  if (input.weights !== undefined) {
    const bytes = new Uint8Array(input.weights.length * 8)
    input.weights.forEach((weight, index) => new DataView(bytes.buffer).setFloat64(index * 8, weight, true))
    sections.push({ tag: 4, bytes })
  }

  return serializeEnvelope({ magic: MAGIC, payloadVersion: 1, packageHeader: header, sections })
}

function expectSameGraph(restored: Graph, original: Graph): void {
  expect(restored.kind).toBe(original.kind)
  expect(restored.vertexCount).toBe(original.vertexCount)
  expect(restored.directed).toBe(original.directed)
  expect(restored.weighted).toBe(original.weighted)
  expect(restored.parallelEdges).toBe(original.parallelEdges)
  expect(restored.selfLoops).toBe(original.selfLoops)
  expect(restored.edges()).toStrictEqual(original.edges())
}

describe.each(factories)('%s serialization round trip', (kind, create) => {
  it('restores kind, flags, vertex count, and edges under every flag combination', () => {
    fc.assert(
      fc.property(graphSpecArbitrary({ minWeight: -1000, maxWeight: 1000 }), fc.boolean(), (spec, integrity) => {
        fc.pre(supports(kind, spec))
        const original = build(create, spec)
        const bytes = serializeGraph(original, { integrity })
        expectSameGraph(deserializeGraph(bytes), original)
        expect(serializeGraph(deserializeGraph(bytes), { integrity })).toStrictEqual(bytes)
      }),
    )
  })

  it('restores an empty graph and a graph of isolated vertices', () => {
    for (const vertexCount of [0, 1_000]) {
      const original = create({ vertexCount, directed: false, weighted: true })
      expectSameGraph(deserializeGraph(serializeGraph(original)), original)
    }
  })
})

describe('serializeGraph', () => {
  it('round-trips a multigraph with self-loops as compressed sparse rows', () => {
    const original = compressedSparseRowGraph({
      vertexCount: 3,
      directed: false,
      weighted: true,
      parallelEdges: true,
      selfLoops: true,
      edges: [
        [0, 0, 1.25],
        [2, 1, -4],
        [1, 2, 9],
        [0, 2, 0],
      ],
    })
    expectSameGraph(deserializeGraph(serializeGraph(original)), original)
  })

  it('refuses anything this package did not produce', () => {
    const board = gridAdjacency({ rows: 2, columns: 2 })
    const handBuilt = { ...compressedSparseRowGraph({ vertexCount: 1, directed: true, weighted: false }) }
    expect(captureError(() => serializeGraph(board as unknown as Graph))).toEqual(invalidInput('FOREIGN_GRAPH'))
    expect(captureError(() => serializeGraph(handBuilt))).toEqual(invalidInput('FOREIGN_GRAPH'))
  })

  it('refuses to write more vertices than its own decoder accepts', () => {
    const graph = compressedSparseRowGraph({
      vertexCount: GRAPH_MAX_DECODE_VERTICES + 1,
      directed: true,
      weighted: false,
    })
    expect(captureError(() => serializeGraph(graph))).toEqual(invalidInput('SERIALIZATION_LIMIT_EXCEEDED'))
  })
})

describe('deserializeGraph', () => {
  it('gives back the mutators of an adjacency list once kind narrows the result', () => {
    const original = adjacencyListGraph({ vertexCount: 2, directed: true, weighted: false, edges: [[0, 1]] })
    const restored = deserializeGraph(serializeGraph(original))
    expectTypeOf(restored).toEqualTypeOf<Graph>()
    expect(restored.kind).toBe('adjacency-list')
    if (restored.kind !== 'adjacency-list') {
      return
    }
    expectTypeOf(restored).toEqualTypeOf<MutableGraph>()
    expect(restored.addVertex()).toBe(2)
    expect(restored.addEdge(1, 2)).toBe(true)
    expect(restored.edges()).toStrictEqual({
      sources: Int32Array.of(0, 1),
      targets: Int32Array.of(1, 2),
      weights: undefined,
    })
  })

  it('accepts a hand-crafted canonical artifact', () => {
    const graph = deserializeGraph(craft({ vertexCount: 3, sources: [0, 0, 2], targets: [1, 2, 0] }))
    expect(graph.kind).toBe('compressed-sparse-row')
    expect([...graph.neighbors(0)]).toStrictEqual([1, 2])
  })

  it('refuses a vertex count past the decode budget before allocating', () => {
    const bytes = craft({ vertexCount: GRAPH_MAX_DECODE_VERTICES + 1, sources: [], targets: [] })
    expect(bytes.byteLength).toBeLessThan(100)
    expect(captureError(() => deserializeGraph(bytes))).toEqual(parseFailure('DECODE_BUDGET_EXCEEDED'))
  })

  it('refuses an adjacency matrix past GRAPH_MAX_MATRIX_BYTES', () => {
    expect(
      captureError(() =>
        deserializeGraph(craft({ kindTag: 3, flags: 3, vertexCount: 6_000, sources: [], targets: [] })),
      ),
    ).toEqual(parseFailure('DECODE_BUDGET_EXCEEDED'))
  })

  it('names the defect of each malformed payload', () => {
    const cases: Array<[Parameters<typeof parseFailure>[0], Uint8Array]> = [
      ['UNKNOWN_KIND', craft({ kindTag: 9, vertexCount: 1, sources: [], targets: [] })],
      ['INVALID_PACKAGE_HEADER', craft({ flags: 16, vertexCount: 1, sources: [], targets: [] })],
      ['INVALID_PACKAGE_HEADER', craft({ header: new Uint8Array(4), vertexCount: 1, sources: [], targets: [] })],
      ['INVALID_GRAPH_FLAGS', craft({ kindTag: 3, flags: 1 | 4, vertexCount: 1, sources: [], targets: [] })],
      ['INVALID_EDGE_SEQUENCE', craft({ vertexCount: 2, sources: [0], targets: [2] })],
      ['INVALID_EDGE_SEQUENCE', craft({ vertexCount: 3, sources: [0, 0], targets: [2, 1] })],
      ['INVALID_EDGE_SEQUENCE', craft({ flags: 0, vertexCount: 3, sources: [2], targets: [1] })],
      [
        'INVALID_EDGE_SEQUENCE',
        craft({ flags: 1 | 2, vertexCount: 2, sources: [0], targets: [1], weights: [Number.NaN] }),
      ],
      ['INVALID_GRAPH_FLAGS', craft({ vertexCount: 2, sources: [1], targets: [1] })],
      ['INVALID_GRAPH_FLAGS', craft({ vertexCount: 2, sources: [0, 0], targets: [1, 1] })],
      ['INVALID_SECTION_GEOMETRY', craft({ vertexCount: 2, sources: [], targets: [], countBytes: new Uint8Array(9) })],
      ['INVALID_SECTION_GEOMETRY', craft({ flags: 1 | 2, vertexCount: 2, sources: [0], targets: [1] })],
      ['INVALID_SECTION_GEOMETRY', craft({ vertexCount: 2, sources: [0], targets: [1], weights: [1] })],
      ['INVALID_MAGIC', Uint8Array.of(1, 2, 3, 4, ...new Uint8Array(40))],
    ]

    const widthless = new Uint8Array(10)
    new DataView(widthless.buffer).setUint32(0, 2, true)
    widthless[8] = 3
    widthless[9] = 4
    cases.push(['INVALID_SECTION_GEOMETRY', craft({ vertexCount: 2, sources: [], targets: [], countBytes: widthless })])

    for (const [code, bytes] of cases) {
      expect({ code, error: captureError(() => deserializeGraph(bytes)) }).toEqual({ code, error: parseFailure(code) })
    }
  })

  it('refuses truncated bytes and a newer payload version', () => {
    const bytes = serializeGraph(
      compressedSparseRowGraph({ vertexCount: 2, directed: true, weighted: false, edges: [[0, 1]] }),
    )
    expect(captureError(() => deserializeGraph(bytes.subarray(0, bytes.byteLength - 1)))).toEqual(
      parseFailure('TRUNCATED_PAYLOAD'),
    )

    const header = new Uint8Array(8)
    header[0] = 2
    const newer = serializeEnvelope({ magic: MAGIC, payloadVersion: 2, packageHeader: header, sections: [] })
    expect(captureError(() => deserializeGraph(newer))).toEqual(parseFailure('UNSUPPORTED_PAYLOAD_VERSION'))
  })
})

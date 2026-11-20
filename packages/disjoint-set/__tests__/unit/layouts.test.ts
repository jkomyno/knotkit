import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { serializeEnvelope, stringCodec } from 'knotkit/wire'
import {
  DISJOINT_SET_KINDS,
  DISJOINT_SET_PARSE_ERROR_CODES,
  DisjointSetParseError,
  GROWABLE_DISJOINT_SET_KINDS,
  __GROWABLE_DISJOINT_SET_LAYOUTS,
  indexedDisjointSet,
} from '../../src'
import { deserializeDisjointSet, serializeDisjointSet } from '../../src/wire'

const SHARED_BINARY_PARSE_CODES = [
  'INVALID_MAGIC',
  'UNSUPPORTED_ENVELOPE_VERSION',
  'UNSUPPORTED_PAYLOAD_VERSION',
  'INVALID_SECTION_GEOMETRY',
  'NONZERO_PADDING',
  'MISALIGNED_SECTION',
  'TRUNCATED_PAYLOAD',
  'INVALID_CODEC_RESULT',
  'DECODE_BUDGET_EXCEEDED',
  'UNSTABLE_BUFFER',
  'WRONG_FORMAT',
  'INTEGRITY_MISMATCH',
] as const

describe('DISJOINT_SET_KINDS', () => {
  it('covers every kind a factory in this package reports', () => {
    const reported = [
      indexedDisjointSet(1).kind,
      ...Object.values(__GROWABLE_DISJOINT_SET_LAYOUTS).map((create) => create(['a']).kind),
    ]

    expect([...DISJOINT_SET_KINDS].toSorted()).toEqual(reported.toSorted())
  })
})

describe('__GROWABLE_DISJOINT_SET_LAYOUTS', () => {
  it('holds one factory per growable kind', () => {
    expect(Object.keys(__GROWABLE_DISJOINT_SET_LAYOUTS).toSorted()).toEqual([...GROWABLE_DISJOINT_SET_KINDS].toSorted())
  })

  it('builds a set that reports the kind it is keyed by', () => {
    for (const [kind, create] of Object.entries(__GROWABLE_DISJOINT_SET_LAYOUTS)) {
      expect(create(['a', 'b']).kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout for every other caller', () => {
    expect(Object.isFrozen(__GROWABLE_DISJOINT_SET_LAYOUTS)).toBe(true)
  })
})

describe('binary layout enrollment', () => {
  it('round-trips every kind and matches its golden artifact', async () => {
    const results = DISJOINT_SET_KINDS.map((kind) => {
      if (kind === 'indexed') {
        const source = indexedDisjointSet(3)
        source.unite(0, 2)
        const bytes = serializeDisjointSet(source)
        const restored = deserializeDisjointSet(bytes)

        return { kind, bytes, restoredKind: restored.kind, observation: restored.areConnected(0, 2), expected: true }
      }

      const source = __GROWABLE_DISJOINT_SET_LAYOUTS[kind](['alpha', 'beta', 'gamma'])
      source.unite('alpha', 'gamma')
      const bytes = serializeDisjointSet(source, stringCodec)
      const restored = deserializeDisjointSet(bytes, {
        codec: stringCodec,
        create: __GROWABLE_DISJOINT_SET_LAYOUTS[kind],
      })

      return {
        kind,
        bytes,
        restoredKind: restored.kind,
        observation: [[...restored.elements()], restored.areConnected('alpha', 'gamma')],
        expected: [[...source.elements()], true],
      }
    })

    for (const { kind, bytes, restoredKind, observation, expected } of results) {
      const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))
      expect(restoredKind).toBe(kind)
      expect(observation).toEqual(expected)
      expect(bytes).toEqual(fixture)
    }
  })

  it('keeps every shared binary parse-code spelling', () => {
    expect(DISJOINT_SET_PARSE_ERROR_CODES).toEqual(expect.arrayContaining([...SHARED_BINARY_PARSE_CODES]))
  })

  it('maps truncated and foreign envelopes to DisjointSetParseError', () => {
    const bytes = serializeDisjointSet(indexedDisjointSet(1))
    const deserializeTruncated = () => deserializeDisjointSet(bytes.slice(0, -1))
    expect(deserializeTruncated).toThrow(DisjointSetParseError)
    expect(deserializeTruncated).toThrow(
      expect.objectContaining<Partial<DisjointSetParseError>>({
        moduleName: 'knotkit/disjoint-set',
        code: 'TRUNCATED_PAYLOAD',
      }),
    )

    for (const magic of ['KKHP', 'KKSS', 'KKTR']) {
      const foreign = serializeEnvelope({
        magic: new TextEncoder().encode(magic),
        payloadVersion: 1,
        packageHeader: new Uint8Array(),
        sections: [],
      })
      const deserializeForeign = () => deserializeDisjointSet(foreign)
      expect(deserializeForeign).toThrow(DisjointSetParseError)
      expect(deserializeForeign).toThrow(
        expect.objectContaining<Partial<DisjointSetParseError>>({ code: 'INVALID_MAGIC' }),
      )
    }
  })
})

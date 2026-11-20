import { readFile } from 'node:fs/promises'
import { serializeEnvelope, stringCodec } from 'knotkit/wire'
import {
  DISJOINT_SET_PARSE_ERROR_CODES,
  DisjointSetInvalidInputError,
  DisjointSetParseError,
  GROWABLE_DISJOINT_SET_KINDS,
  __GROWABLE_DISJOINT_SET_LAYOUTS,
  indexedDisjointSet,
} from '../../src'
import { deserializeDisjointSet, deserializeDisjointSetJson, serializeDisjointSet } from '../../src/wire'

const isString = (value: unknown): value is string => typeof value === 'string'

describe('binary disjoint-set serialization', () => {
  for (const kind of GROWABLE_DISJOINT_SET_KINDS) {
    it(`round-trips the ${kind} layout`, () => {
      const source = __GROWABLE_DISJOINT_SET_LAYOUTS[kind](['a', 'b', 'c', 'd'])
      source.unite('a', 'c')
      source.unite('b', 'd')

      const bytes = serializeDisjointSet(source, stringCodec)
      const restored = deserializeDisjointSet(bytes, {
        codec: stringCodec,
        isElement: isString,
        create: __GROWABLE_DISJOINT_SET_LAYOUTS[kind],
      })

      expect(restored.kind).toBe(kind)
      expect(restored.size).toBe(source.size)
      expect(restored.setCount).toBe(source.setCount)
      expect([...restored.elements()]).toEqual([...source.elements()])
      for (const left of source.elements()) {
        for (const right of source.elements()) {
          expect(restored.areConnected(left, right)).toBe(source.areConnected(left, right))
        }
      }
    })
  }

  it('round-trips indexed sets and can synthesize their numeric elements into a growable layout', () => {
    const source = indexedDisjointSet(5)
    source.unite(0, 4)
    source.unite(1, 3)
    const bytes = serializeDisjointSet(source)

    const indexed = deserializeDisjointSet(bytes)
    const growable = deserializeDisjointSet(bytes, { create: __GROWABLE_DISJOINT_SET_LAYOUTS.object })

    expect(indexed.kind).toBe('indexed')
    expect([...indexed.elements()]).toEqual([0, 1, 2, 3, 4])
    expect(growable.kind).toBe('object')
    expect([...growable.elements()]).toEqual([0, 1, 2, 3, 4])
    expect(growable.areConnected(0, 4)).toBe(true)
    expect(growable.areConnected(1, 3)).toBe(true)
  })

  it.each([0, 1, 256, 65_536])('round-trips indexed width boundary N = %i', (size) => {
    const restored = deserializeDisjointSet(serializeDisjointSet(indexedDisjointSet(size)))

    expect(restored.size).toBe(size)
    expect(restored.setCount).toBe(size)
  })

  it('round-trips a fully united growable set', () => {
    const source = __GROWABLE_DISJOINT_SET_LAYOUTS['struct-of-arrays'](['a', 'b', 'c'])
    source.unite('a', 'b')
    source.unite('b', 'c')

    const restored = deserializeDisjointSet(serializeDisjointSet(source, stringCodec), {
      codec: stringCodec,
      create: __GROWABLE_DISJOINT_SET_LAYOUTS['struct-of-arrays'],
    })

    expect(restored.setCount).toBe(1)
    expect(restored.areConnected('a', 'c')).toBe(true)
  })

  it('rejects a label section truncated at an element boundary even when envelope geometry remains valid', () => {
    const bytes = serializeDisjointSet(indexedDisjointSet(4))
    const changed = bytes.slice()
    const headerLength = new DataView(changed.buffer).getUint16(8, true)
    const labelDirectoryOffset = 16 + headerLength
    const labelOffset = new DataView(changed.buffer).getUint32(labelDirectoryOffset + 4, true)
    const labelLength = new DataView(changed.buffer).getUint32(labelDirectoryOffset + 8, true)
    new DataView(changed.buffer).setUint32(labelDirectoryOffset + 8, labelLength - 1, true)
    changed[labelOffset + labelLength - 1] = 0

    expect(() => deserializeDisjointSet(changed)).toThrow(expect.objectContaining({ code: 'INVALID_SECTION_GEOMETRY' }))
  })

  it('rejects non-injective element codecs before emitting an artifact', () => {
    const source = __GROWABLE_DISJOINT_SET_LAYOUTS.object(['a', 'b'])
    const codec = {
      encode: () => Uint8Array.of(1),
      decode: () => ({ value: 'decoded', bytesRead: 1 }),
    }

    expect(() => serializeDisjointSet(source, codec)).toThrow(
      expect.objectContaining<Partial<DisjointSetInvalidInputError>>({ code: 'NON_INJECTIVE_CODEC' }),
    )
  })

  it('maps a codec decode failure before constructing a structure', () => {
    const source = __GROWABLE_DISJOINT_SET_LAYOUTS.object(['a'])
    const bytes = serializeDisjointSet(source, stringCodec)
    const failure = new Error('codec stopped')

    expect(() =>
      deserializeDisjointSet(bytes, {
        codec: {
          encode: stringCodec.encode,
          decode: () => {
            throw failure
          },
        },
      }),
    ).toThrow(
      expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('codec stopped') }),
    )
  })

  it('maps a codec encode failure to the package invalid-input contract', () => {
    const source = __GROWABLE_DISJOINT_SET_LAYOUTS.object(['a'])
    const codec = {
      encode: () => {
        throw new Error('codec stopped')
      },
      decode: stringCodec.decode,
    }

    expect(() => serializeDisjointSet(source, codec)).toThrow(
      expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('codec stopped') }),
    )
  })

  it('maps a decoded value rejected by isElement to the indexed codec-result failure', () => {
    const source = __GROWABLE_DISJOINT_SET_LAYOUTS.object(['a'])
    const bytes = serializeDisjointSet(source, stringCodec)

    expect(() =>
      deserializeDisjointSet(bytes, { codec: stringCodec, isElement: (_value): _value is string => false }),
    ).toThrow(expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('index 0') }))
  })

  it('rejects foreign package magic', () => {
    const foreign = serializeEnvelope({
      magic: Uint8Array.of(0x4b, 0x4b, 0x54, 0x52),
      payloadVersion: 1,
      packageHeader: new Uint8Array(20),
      sections: [],
    })

    expect(() => deserializeDisjointSet(foreign)).toThrow(expect.objectContaining({ code: 'INVALID_MAGIC' }))
  })

  it('rejects a growable artifact when its codec is missing', () => {
    const source = __GROWABLE_DISJOINT_SET_LAYOUTS.object(['a'])
    const bytes = serializeDisjointSet(source, stringCodec)

    expect(() => deserializeDisjointSet(bytes)).toThrow(DisjointSetInvalidInputError)
    expect(() => deserializeDisjointSet(bytes)).toThrow(
      expect.objectContaining<Partial<DisjointSetInvalidInputError>>({ code: 'MISSING_ELEMENT_CODEC' }),
    )
  })

  it('enforces the decode budget before reading sections', () => {
    const changed = serializeDisjointSet(indexedDisjointSet(0))
    new DataView(changed.buffer).setUint32(20, 1_000_001, true)

    expect(() => deserializeDisjointSet(changed)).toThrow(expect.objectContaining({ code: 'DECODE_BUDGET_EXCEEDED' }))
  })

  it('rejects a SharedArrayBuffer-backed view', () => {
    const bytes = serializeDisjointSet(indexedDisjointSet(1))
    const shared = new Uint8Array(new SharedArrayBuffer(bytes.byteLength))
    shared.set(bytes)

    expect(() => deserializeDisjointSet(shared)).toThrow(expect.objectContaining({ code: 'UNSTABLE_BUFFER' }))
  })

  it('uses explicit rename failures in both directions', () => {
    expect(() => deserializeDisjointSet({ schemaVersion: 1, kind: 'indexed', elements: [], labels: [] })).toThrow(
      expect.objectContaining({ code: 'WRONG_FORMAT' }),
    )
    expect(() => deserializeDisjointSetJson(serializeDisjointSet(indexedDisjointSet(0)))).toThrow(
      expect.objectContaining({ code: 'WRONG_FORMAT' }),
    )
    expect(() =>
      deserializeDisjointSet(JSON.parse(JSON.stringify(serializeDisjointSet(indexedDisjointSet(1))))),
    ).toThrow(DisjointSetParseError)
  })

  it('verifies optional integrity metadata when present', () => {
    const bytes = serializeDisjointSet(indexedDisjointSet(3), { integrity: true })
    bytes[16] ^= 1

    expect(() => deserializeDisjointSet(bytes)).toThrow(expect.objectContaining({ code: 'INTEGRITY_MISMATCH' }))
  })

  it('lists every binary parse failure code once', () => {
    expect(new Set(DISJOINT_SET_PARSE_ERROR_CODES).size).toBe(DISJOINT_SET_PARSE_ERROR_CODES.length)
    expect(DISJOINT_SET_PARSE_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'INVALID_MAGIC',
        'UNSUPPORTED_PAYLOAD_VERSION',
        'INVALID_SECTION_GEOMETRY',
        'INVALID_CODEC_RESULT',
        'DECODE_BUDGET_EXCEEDED',
        'UNSTABLE_BUFFER',
        'WRONG_FORMAT',
        'INTEGRITY_MISMATCH',
      ]),
    )
  })

  const goldenCases = [
    {
      kind: 'indexed',
      bytes: () => {
        const set = indexedDisjointSet(3)
        set.unite(0, 2)
        return serializeDisjointSet(set)
      },
    },
    ...GROWABLE_DISJOINT_SET_KINDS.map((kind) => ({
      kind,
      bytes: () => {
        const set = __GROWABLE_DISJOINT_SET_LAYOUTS[kind](['alpha', 'beta', 'gamma'])
        set.unite('alpha', 'gamma')
        return serializeDisjointSet(set, stringCodec)
      },
    })),
  ] as const

  it.each(goldenCases)('matches the $kind golden fixture', async ({ kind, bytes }) => {
    const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))

    expect(bytes()).toEqual(fixture)
  })
})

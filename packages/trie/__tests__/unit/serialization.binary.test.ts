import { readFile } from 'node:fs/promises'
import { captureError, editArtifact, layoutRows, wireConformanceRows } from 'knotkit/testing'
import { inspectEnvelope, serializeEnvelope, encodeStringTable, uint32Codec } from 'knotkit/wire'
import {
  SEGMENTED_TRIE_KINDS,
  __SEGMENTED_TRIE_LAYOUTS,
  TRIE_PARSE_ERROR_CODES,
  TrieInvalidInputError,
} from '../../src'
import {
  deserializeSegmentedTrie,
  deserializeSegmentedTrieJson,
  serializeSegmentedTrie,
  serializeSegmentedTrieJson,
} from '../../src/wire'
import { withCurrentProducerVersion } from './helpers/golden'

describe('binary segmented-trie serialization', () => {
  it.each(layoutRows(SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS))(
    'round-trips %s with exact entry order',
    (_kind, create) => {
      const source = create([
        { segments: ['a'], value: 1 },
        { segments: ['a', 'b'], value: 2 },
        { segments: ['c'], value: 3 },
      ])
      const restored = deserializeSegmentedTrie(serializeSegmentedTrie(source, uint32Codec), {
        codec: uint32Codec,
      })

      expect(restored.kind).toBe(source.kind)
      expect([...restored.entries()]).toEqual([...source.entries()])
    },
  )

  it.each(layoutRows(SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS))(
    'round-trips empty, empty-key, and empty-string cases through %s',
    (_kind, create) => {
      const cases = [create<number>(), create([{ segments: [], value: 1 }]), create([{ segments: [''], value: 2 }])]

      for (const source of cases) {
        const restored = deserializeSegmentedTrie(serializeSegmentedTrie(source, uint32Codec), {
          codec: uint32Codec,
        })

        expect([...restored.entries()]).toEqual([...source.entries()])
      }
    },
  )

  it.each(layoutRows(SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS))(
    'round-trips shared prefixes and Unicode through %s',
    (_kind, create) => {
      const source = create([
        { segments: ['caffè', '😀', 'shared', 'alpha'], value: 1 },
        { segments: ['caffè', '😀', 'shared', 'beta'], value: 2 },
        { segments: ['東京', '𠮷'], value: 3 },
      ])
      const restored = deserializeSegmentedTrie(serializeSegmentedTrie(source, uint32Codec), {
        codec: uint32Codec,
      })

      expect([...restored.entries()]).toEqual([...source.entries()])
    },
  )

  it('preserves exact entry order when restoring into the other layout', () => {
    for (const sourceKind of SEGMENTED_TRIE_KINDS) {
      const targetKind = sourceKind === 'uncompressed' ? 'compressed' : 'uncompressed'
      const source = __SEGMENTED_TRIE_LAYOUTS[sourceKind]([
        { segments: ['a', 'deep'], value: 1 },
        { segments: ['a'], value: 2 },
        { segments: ['b'], value: 3 },
      ])
      const restored = deserializeSegmentedTrie(serializeSegmentedTrie(source, uint32Codec), {
        codec: uint32Codec,
        create: __SEGMENTED_TRIE_LAYOUTS[targetKind],
      })

      expect(restored.kind).toBe(targetKind)
      expect([...restored.entries()]).toEqual([...source.entries()])
    }
  })

  it('rejects unpaired surrogates with the package segment code', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['\ud800'], value: 1 }])

    expect(() => serializeSegmentedTrie(source, uint32Codec)).toThrow(
      expect.objectContaining<Partial<TrieInvalidInputError>>({ code: 'INVALID_SEGMENT' }),
    )
  })

  it('rejects a repeated string-table segment that would resolve two keys alike', () => {
    const bytes = artifact({
      strings: ['a', 'a'],
      rows: [
        [0xffff_ffff, 0xffff_ffff, false],
        [0, 0, true],
        [0, 1, true],
      ],
      values: [1, 2],
    })

    expect(() => deserializeSegmentedTrie(bytes, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'INVALID_SECTION_GEOMETRY' }),
    )
  })

  it('rejects a noncanonical but structurally valid node and string ordering', () => {
    const bytes = artifact({
      strings: ['a', 'b'],
      rows: [
        [0xffff_ffff, 0xffff_ffff, false],
        [0, 1, true],
        [0, 0, true],
      ],
      values: [1, 2],
    })

    expect(() => deserializeSegmentedTrie(bytes, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'INVALID_SECTION_GEOMETRY' }),
    )
  })

  it('rejects an unproductive node that cannot occur in a canonical trie table', () => {
    const bytes = artifact({
      strings: ['a', 'unused'],
      rows: [
        [0xffff_ffff, 0xffff_ffff, false],
        [0, 0, true],
        [0, 1, false],
      ],
      values: [1],
    })

    expect(() => deserializeSegmentedTrie(bytes, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'INVALID_SECTION_GEOMETRY' }),
    )
  })

  it('rejects a string-table count mismatch before decoding values', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }])
    const bytes = editArtifact(serializeSegmentedTrie(source, uint32Codec), {
      sections: { 1: (strings) => strings.fill(0xff, 4, 8) },
    })
    const decode = vi.fn<typeof uint32Codec.decode>(uint32Codec.decode)

    expect(() => deserializeSegmentedTrie(bytes, { codec: { encode: uint32Codec.encode, decode } })).toThrow(
      expect.objectContaining({ code: 'INVALID_SECTION_GEOMETRY' }),
    )
    expect(decode).not.toHaveBeenCalled()
  })

  it('rejects a non-preceding parent before values are decoded', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }])
    const bytes = editArtifact(serializeSegmentedTrie(source, uint32Codec), {
      sections: { 2: (nodes) => nodes.fill(1, 3, 4) },
    })
    const decode = vi.fn<typeof uint32Codec.decode>(uint32Codec.decode)

    expect(() => deserializeSegmentedTrie(bytes, { codec: { encode: uint32Codec.encode, decode } })).toThrow(
      expect.objectContaining({ code: 'INVALID_SECTION_GEOMETRY' }),
    )
    expect(decode).not.toHaveBeenCalled()
  })

  it('rejects an out-of-range segment index before values are decoded', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }])
    const bytes = editArtifact(serializeSegmentedTrie(source, uint32Codec), {
      sections: { 2: (nodes) => nodes.fill(10, 4, 5) },
    })
    const decode = vi.fn<typeof uint32Codec.decode>(uint32Codec.decode)

    expect(() => deserializeSegmentedTrie(bytes, { codec: { encode: uint32Codec.encode, decode } })).toThrow(
      expect.objectContaining({ code: 'INVALID_SECTION_GEOMETRY' }),
    )
    expect(decode).not.toHaveBeenCalled()
  })

  it('enforces the node budget before values are decoded', () => {
    const bytes = editArtifact(serializeSegmentedTrie(__SEGMENTED_TRIE_LAYOUTS.uncompressed<number>(), uint32Codec), {
      header: (header) => header.setUint32(4, 1_000_001, true),
    })
    const decode = vi.fn<typeof uint32Codec.decode>(uint32Codec.decode)

    expect(() => deserializeSegmentedTrie(bytes, { codec: { encode: uint32Codec.encode, decode } })).toThrow(
      expect.objectContaining({ code: 'DECODE_BUDGET_EXCEEDED' }),
    )
    expect(decode).not.toHaveBeenCalled()
  })

  it('rejects a non-injective value codec before emitting an artifact', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([
      { segments: ['a'], value: 1 },
      { segments: ['b'], value: 2 },
    ])
    const codec = {
      encode: () => Uint8Array.of(1),
      decode: () => ({ value: 1, bytesRead: 1 }),
    }

    expect(() => serializeSegmentedTrie(source, codec)).toThrow(
      expect.objectContaining<Partial<TrieInvalidInputError>>({ code: 'NON_INJECTIVE_CODEC' }),
    )
  })

  it('maps a codec encode failure to the package invalid-input contract', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }])
    const codec = {
      encode: () => {
        throw new Error('codec stopped')
      },
      decode: uint32Codec.decode,
    }

    expect(() => serializeSegmentedTrie(source, codec)).toThrow(
      expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('codec stopped') }),
    )
  })

  it('rejects a missing value codec as a caller-contract violation on both paths', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }])
    const bytes = serializeSegmentedTrie(source, uint32Codec)

    expect(() => serializeSegmentedTrie(source, undefined as unknown as typeof uint32Codec)).toThrow(
      expect.objectContaining<Partial<TrieInvalidInputError>>({ code: 'MISSING_ELEMENT_CODEC' }),
    )
    expect(() => deserializeSegmentedTrie(bytes, undefined as unknown as { codec: typeof uint32Codec })).toThrow(
      expect.objectContaining<Partial<TrieInvalidInputError>>({ code: 'MISSING_ELEMENT_CODEC' }),
    )
    expect(TRIE_PARSE_ERROR_CODES).not.toContain('MISSING_ELEMENT_CODEC')
  })

  it('uses explicit rename failures in both directions', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }])
    const json = serializeSegmentedTrieJson(source)
    const binary = serializeSegmentedTrie(source, uint32Codec)

    expect(() => deserializeSegmentedTrie(json, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'WRONG_FORMAT' }),
    )
    expect(() => deserializeSegmentedTrieJson(binary)).toThrow(expect.objectContaining({ code: 'WRONG_FORMAT' }))
  })

  it('writes an integrity section on request and still round-trips', () => {
    const source = __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }])
    const checked = serializeSegmentedTrie(source, uint32Codec, { integrity: true })

    expect(inspectEnvelope(checked).integrity).toBe(true)
    expect(deserializeSegmentedTrie(checked, { codec: uint32Codec }).size).toBe(1)
  })

  it('lists every binary parse code once', () => {
    expect(new Set(TRIE_PARSE_ERROR_CODES).size).toBe(TRIE_PARSE_ERROR_CODES.length)
  })

  it.each(layoutRows(SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS))(
    'matches the %s golden fixture',
    async (kind, create) => {
      const source = create([
        { segments: [], value: 0 },
        { segments: ['alpha', 'shared'], value: 1 },
        { segments: ['alpha', 'other'], value: 2 },
      ])
      const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))

      expect(serializeSegmentedTrie(source, uint32Codec)).toEqual(withCurrentProducerVersion(fixture))
      expect(deserializeSegmentedTrie(fixture, { codec: uint32Codec }).kind).toBe(kind)
    },
  )
})

interface ArtifactInput {
  readonly strings: readonly string[]
  readonly rows: readonly (readonly [parent: number, segment: number, hasValue: boolean])[]
  readonly values: readonly number[]
}

function artifact(input: ArtifactInput): Uint8Array {
  const header = new Uint8Array(24)
  const headerView = new DataView(header.buffer)

  headerView.setUint8(0, 1)
  headerView.setUint8(1, 1)
  headerView.setUint8(2, 1)
  headerView.setUint32(4, input.rows.length, true)
  headerView.setUint32(8, input.values.length, true)
  headerView.setUint32(12, input.strings.length, true)
  headerView.setUint16(16, 0, true)
  headerView.setUint16(18, 1, true)

  const nodes = new Uint8Array(input.rows.length * 3)

  for (let index = 0; index < input.rows.length; index += 1) {
    const offset = index * 3

    nodes[offset] = input.rows[index][0]
    nodes[offset + 1] = input.rows[index][1]
    nodes[offset + 2] = input.rows[index][2] ? 1 : 0
  }

  const values = new Uint8Array(input.values.length * 4)
  const valueView = new DataView(values.buffer)

  for (let index = 0; index < input.values.length; index += 1) {
    valueView.setUint32(index * 4, input.values[index], true)
  }

  return serializeEnvelope({
    magic: Uint8Array.of(0x4b, 0x4b, 0x54, 0x52),
    payloadVersion: 1,
    packageHeader: header,
    sections: [
      { tag: 1, bytes: encodeStringTable(input.strings) },
      { tag: 2, bytes: nodes },
      { tag: 3, bytes: values },
    ],
  })
}

function deserializeNumberTrie(value: unknown): unknown {
  return deserializeSegmentedTrie(value, { codec: uint32Codec })
}

describe('deserializeSegmentedTrie', () => {
  const sample = serializeSegmentedTrie(
    __SEGMENTED_TRIE_LAYOUTS.uncompressed([{ segments: ['a'], value: 1 }]),
    uint32Codec,
  )
  const deserialize = deserializeNumberTrie
  const failingCodec = {
    encode: uint32Codec.encode,
    decode: (): never => {
      throw new TypeError('codec stopped')
    },
  }
  const rows = wireConformanceRows({
    sample,
    deserialize,
    probes: {
      'invalid-codec-result': () => deserializeSegmentedTrie(sample, { codec: failingCodec }),
      'decode-budget-exceeded': () =>
        deserialize(editArtifact(sample, { header: (header) => header.setUint32(4, 1_000_001, true) })),
      'unknown-kind': () => deserialize(editArtifact(sample, { header: (header) => header.setUint8(0, 0xee) })),
    },
  })

  it.each(rows)('raises %s as a knotkit/trie parse error', (code, probe) => {
    expect(captureError(probe)).toMatchObject({ _tag: 'ParseError', moduleName: 'knotkit/trie', code })
  })
})

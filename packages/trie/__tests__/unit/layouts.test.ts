import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { serializeEnvelope, uint32Codec } from 'knotkit/wire'
import { SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS, TRIE_PARSE_ERROR_CODES, TrieParseError } from '../../src'
import { deserializeSegmentedTrie, serializeSegmentedTrie } from '../../src/wire'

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

describe('__SEGMENTED_TRIE_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(__SEGMENTED_TRIE_LAYOUTS).toSorted()).toEqual([...SEGMENTED_TRIE_KINDS].toSorted())
  })

  it('builds a trie that reports the kind it is keyed by', () => {
    for (const [kind, create] of Object.entries(__SEGMENTED_TRIE_LAYOUTS)) {
      expect(create<number>().kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout for every other caller', () => {
    expect(Object.isFrozen(__SEGMENTED_TRIE_LAYOUTS)).toBe(true)
  })
})

describe('binary layout enrollment', () => {
  it.each(Object.entries(__SEGMENTED_TRIE_LAYOUTS))(
    'round-trips and matches the %s golden artifact',
    async (kind, create) => {
      const source = create([
        { segments: [], value: 0 },
        { segments: ['alpha', 'shared'], value: 1 },
        { segments: ['alpha', 'other'], value: 2 },
      ])
      const bytes = serializeSegmentedTrie(source, uint32Codec)
      const restored = deserializeSegmentedTrie(bytes, { codec: uint32Codec })
      const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))

      expect(restored.kind).toBe(kind)
      expect([...restored.entries()]).toEqual([...source.entries()])
      expect(bytes).toEqual(fixture)
    },
  )

  it('keeps every shared binary parse-code spelling', () => {
    expect(TRIE_PARSE_ERROR_CODES).toEqual(expect.arrayContaining([...SHARED_BINARY_PARSE_CODES]))
  })

  it('maps truncated and foreign envelopes to TrieParseError', () => {
    const bytes = serializeSegmentedTrie(__SEGMENTED_TRIE_LAYOUTS.uncompressed<number>(), uint32Codec)
    const deserializeTruncated = () => deserializeSegmentedTrie(bytes.slice(0, -1), { codec: uint32Codec })
    expect(deserializeTruncated).toThrow(TrieParseError)
    expect(deserializeTruncated).toThrow(
      expect.objectContaining<Partial<TrieParseError>>({
        moduleName: 'knotkit/trie',
        code: 'TRUNCATED_PAYLOAD',
      }),
    )

    for (const magic of ['KKDS', 'KKHP', 'KKSS']) {
      const foreign = serializeEnvelope({
        magic: new TextEncoder().encode(magic),
        payloadVersion: 1,
        packageHeader: new Uint8Array(),
        sections: [],
      })
      const deserializeForeign = () => deserializeSegmentedTrie(foreign, { codec: uint32Codec })
      expect(deserializeForeign).toThrow(TrieParseError)
      expect(deserializeForeign).toThrow(expect.objectContaining<Partial<TrieParseError>>({ code: 'INVALID_MAGIC' }))
    }
  })
})

import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { WIRE_FAILURE_CODES, serializeEnvelope, uint32Codec } from 'knotkit/wire'
import { SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS, TRIE_PARSE_ERROR_CODES } from '../../src'
import { deserializeSegmentedTrie, serializeSegmentedTrie } from '../../src/wire'
import { withCurrentProducerVersion } from './helpers/golden'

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
      expect(bytes).toEqual(withCurrentProducerVersion(fixture))
    },
  )

  it('keeps every shared binary parse-code spelling', () => {
    expect(TRIE_PARSE_ERROR_CODES).toEqual(expect.arrayContaining(Object.values(WIRE_FAILURE_CODES)))
  })

  it.each(['KKHP', 'KKDS', 'KKSS', 'KKSC', 'KKBS', 'KKGR'])(
    'refuses an artifact carrying the sibling magic %s',
    (magic) => {
      const foreign = serializeEnvelope({
        magic: new TextEncoder().encode(magic),
        payloadVersion: 1,
        packageHeader: new Uint8Array(),
        sections: [],
      })

      expect(() => deserializeSegmentedTrie(foreign, { codec: uint32Codec })).toThrow(
        expect.objectContaining({ moduleName: 'knotkit/trie', code: 'INVALID_MAGIC' }),
      )
    },
  )
})

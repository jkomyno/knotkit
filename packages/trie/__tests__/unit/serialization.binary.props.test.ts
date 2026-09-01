import { test } from '@fast-check/vitest'
import { uint32Codec } from '@knotkit/wire'
import fc from 'fast-check'
import { SEGMENTED_TRIE_KINDS, SEGMENTED_TRIE_LAYOUTS, deserializeSegmentedTrie, serializeSegmentedTrie } from 'src'

const keysArbitrary = fc.uniqueArray(fc.array(fc.string({ maxLength: 8 }), { maxLength: 5 }), {
  maxLength: 50,
  selector: (segments) => JSON.stringify(segments),
})

describe.each(SEGMENTED_TRIE_KINDS)('%s binary serialization', (sourceKind) => {
  test.prop([keysArbitrary])('preserves entry order and reaches a byte fixed point', (keys) => {
    const entries = keys.map((segments, value) => ({ segments, value }))
    const source = SEGMENTED_TRIE_LAYOUTS[sourceKind](entries)
    const bytes = serializeSegmentedTrie(source, uint32Codec)
    const restored = deserializeSegmentedTrie(bytes, { codec: uint32Codec })
    const serializedAgain = serializeSegmentedTrie(restored, uint32Codec)

    return equalEntries([...source.entries()], [...restored.entries()]) && equalBytes(bytes, serializedAgain)
  })

  test.prop([keysArbitrary])('preserves entry order when restored into every layout', (keys) => {
    const entries = keys.map((segments, value) => ({ segments, value }))
    const source = SEGMENTED_TRIE_LAYOUTS[sourceKind](entries)

    return SEGMENTED_TRIE_KINDS.every((targetKind) => {
      const restored = deserializeSegmentedTrie(serializeSegmentedTrie(source, uint32Codec), {
        codec: uint32Codec,
        create: SEGMENTED_TRIE_LAYOUTS[targetKind],
      })
      return equalEntries([...source.entries()], [...restored.entries()])
    })
  })
})

function equalEntries(
  left: readonly { readonly segments: readonly string[]; readonly value: number }[],
  right: readonly { readonly segments: readonly string[]; readonly value: number }[],
): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

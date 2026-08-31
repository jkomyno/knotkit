import { describe, expect, it } from 'vitest'
import { SEGMENTED_TRIE_KINDS, SEGMENTED_TRIE_LAYOUTS } from 'src'

describe('SEGMENTED_TRIE_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(SEGMENTED_TRIE_LAYOUTS).toSorted()).toEqual([...SEGMENTED_TRIE_KINDS].toSorted())
  })

  it('builds a trie that reports the kind it is keyed by', () => {
    for (const [kind, create] of Object.entries(SEGMENTED_TRIE_LAYOUTS)) {
      expect(create<number>().kind).toBe(kind)
    }
  })

  it('rejects mutation, so a caller cannot swap a layout for every other caller', () => {
    expect(Object.isFrozen(SEGMENTED_TRIE_LAYOUTS)).toBe(true)
  })
})

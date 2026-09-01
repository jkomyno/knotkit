import { TrieInvalidInputError, TrieParseError } from '../errors'
import { SEGMENTED_TRIE_LAYOUTS } from '../layouts'
import {
  type SegmentedTrie,
  type SegmentedTrieEntry,
  type SegmentedTrieFactory,
  type SegmentedTrieKind,
  isSegmentedTrieKind,
} from '../segmented-trie'

export interface CapturedSegmentedTrie<V> {
  readonly kind: SegmentedTrieKind
  readonly entries: readonly SegmentedTrieEntry<V>[]
}

/** Copy a trie kind and its entries in documented iteration order. */
export function captureSegmentedTrie<V>(trie: SegmentedTrie<V>): CapturedSegmentedTrie<V> {
  if (!isSegmentedTrieKind(trie.kind)) {
    throw new TrieInvalidInputError('FOREIGN_STRUCTURE', 'serializeSegmentedTrie accepts only a known trie layout')
  }
  return { kind: trie.kind, entries: Array.from(trie.entries()) }
}

/** Reject repeated resolved segment paths, returning their canonical keys. */
export function assertUniqueSegmentedKeys(keys: readonly (readonly string[])[]): void {
  const firstIndexOfKey = new Map<string, number>()
  for (let index = 0; index < keys.length; index += 1) {
    const canonicalKey = JSON.stringify(keys[index])
    const firstIndex = firstIndexOfKey.get(canonicalKey)
    if (firstIndex !== undefined) {
      throw new TrieParseError(
        'DUPLICATE_KEY',
        `Serialized entry at index ${index} repeats the key first stored at index ${firstIndex}`,
      )
    }
    firstIndexOfKey.set(canonicalKey, index)
  }
}

/** Replay validated entries into the recorded or caller-selected layout. */
export function rebuildSegmentedTrie<V>(
  kind: SegmentedTrieKind,
  entries: readonly SegmentedTrieEntry<V>[],
  create?: SegmentedTrieFactory,
): SegmentedTrie<V> {
  assertUniqueSegmentedKeys(entries.map((entry) => entry.segments))
  const trie = create !== undefined ? create<V>() : SEGMENTED_TRIE_LAYOUTS[kind]<V>()
  for (const entry of entries) trie.set(entry.segments, entry.value)
  return trie
}

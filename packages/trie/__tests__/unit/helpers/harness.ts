import { layoutRows } from 'knotkit/testing'
import {
  SEGMENTED_TRIE_KINDS,
  __SEGMENTED_TRIE_LAYOUTS,
  type SegmentedTrieEntry,
  type SegmentedTrieFactory,
  type SegmentedTrieKind,
} from '../../../src'

export const factories: readonly (readonly [kind: SegmentedTrieKind, create: SegmentedTrieFactory])[] = layoutRows(
  SEGMENTED_TRIE_KINDS,
  __SEGMENTED_TRIE_LAYOUTS,
)

export const entry = <V>(key: string, value: V): SegmentedTrieEntry<V> => ({
  segments: key.split('_'),
  value,
})

export { captureError, throughJson } from 'knotkit/testing'

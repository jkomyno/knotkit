import {
  type SegmentedTrieFactory,
  type SegmentedTrieKind,
  uncompressedSegmentedTrie,
} from './uncompressed-segmented-trie'
import { compressedSegmentedTrie } from './compressed-segmented-trie'

/**
 * Every layout, keyed by the `kind` a trie built from it reports.
 *
 * The interface carries both halves of the claim. Extending
 * `Record<Kind, Factory>` is what fails a typecheck when a kind is added and not
 * enrolled here; the two explicit properties are what keep each entry's own
 * signature, so `__SEGMENTED_TRIE_LAYOUTS.compressed` is
 * `typeof compressedSegmentedTrie` rather than merely "some factory", and a
 * caller holding one literal kind gets that layout back.
 */
export interface SegmentedTrieLayouts extends Readonly<Record<SegmentedTrieKind, SegmentedTrieFactory>> {
  readonly uncompressed: typeof uncompressedSegmentedTrie
  readonly compressed: typeof compressedSegmentedTrie
}

/** Every layout, in `SEGMENTED_TRIE_KINDS` order. Frozen, so no caller can swap one for another. */
export const __SEGMENTED_TRIE_LAYOUTS: SegmentedTrieLayouts = Object.freeze({
  uncompressed: uncompressedSegmentedTrie,
  compressed: compressedSegmentedTrie,
})

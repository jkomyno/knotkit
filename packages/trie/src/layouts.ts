import { type SegmentedTrieFactory, type SegmentedTrieKind, segmentedTrie } from './segmented-trie'
import { segmentedTrieCompressed } from './segmented-trie-compressed'

/**
 * Every layout, keyed by the `kind` a trie built from it reports.
 *
 * Iterate this table instead of naming factories one by one: a property
 * sweep, a benchmark, or a caller comparing layouts covers every entry, and a
 * layout added to `SEGMENTED_TRIE_KINDS` fails to typecheck until it is
 * enrolled here too.
 */
export const __SEGMENTED_TRIE_LAYOUTS: Readonly<Record<SegmentedTrieKind, SegmentedTrieFactory>> = Object.freeze({
  uncompressed: segmentedTrie,
  compressed: segmentedTrieCompressed,
})

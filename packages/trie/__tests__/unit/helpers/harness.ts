import { layoutRows } from '@knotkit/testing'
import {
  SEGMENTED_TRIE_KINDS,
  SEGMENTED_TRIE_LAYOUTS,
  type SegmentedTrieEntry,
  type SegmentedTrieFactory,
  type SegmentedTrieKind,
} from 'src'

/**
 * Every layout, derived from the package's own table rather than listed here.
 * A layout added to `SEGMENTED_TRIE_LAYOUTS` is enrolled in every suite that
 * iterates this array without an edit, which is the point of the table
 * existing.
 *
 * Labelled by `kind`, so a failing suite names the same value the failing trie
 * reports.
 */
export const factories: readonly (readonly [kind: SegmentedTrieKind, create: SegmentedTrieFactory])[] = layoutRows(
  SEGMENTED_TRIE_KINDS,
  SEGMENTED_TRIE_LAYOUTS,
)

/** The entry shape tests build inputs from, with the key split on the delimiter under test. */
export const entry = <V>(key: string, value: V): SegmentedTrieEntry<V> => ({
  segments: key.split('_'),
  value,
})

/**
 * `throughJson` sends a serialized segmented trie through JSON the way a caller
 * persisting one would; `captureError` captures a thrown error so the
 * assertions that follow run unconditionally. Both live in `@knotkit/testing`.
 */
export { captureError, throughJson } from '@knotkit/testing'

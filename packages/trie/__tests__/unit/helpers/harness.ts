import {
  SEGMENTED_TRIE_KINDS,
  SEGMENTED_TRIE_LAYOUTS,
  type SegmentedTrieEntry,
  type SegmentedTrieFactory,
  type SegmentedTrieKind,
  type SerializedSegmentedTrie,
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
export const factories: readonly (readonly [kind: SegmentedTrieKind, create: SegmentedTrieFactory])[] =
  SEGMENTED_TRIE_KINDS.map((kind) => [kind, SEGMENTED_TRIE_LAYOUTS[kind]] as const)

/** The entry shape tests build inputs from, with the key split on the delimiter under test. */
export const entry = <V>(key: string, value: V): SegmentedTrieEntry<V> => ({
  segments: key.split('_'),
  value,
})

/** Send a serialized segmented trie through JSON, the way a caller persisting one would. */
export const throughJson = <T>(serialized: SerializedSegmentedTrie<T>): SerializedSegmentedTrie<T> =>
  // JSON.parse is untyped by construction. The shape is checked by the assertions that follow.
  JSON.parse(JSON.stringify(serialized)) as SerializedSegmentedTrie<T>

/**
 * Run `fn` and return the error it throws, so assertions on the error's shape
 * run unconditionally rather than inside a `try`/`catch` (which `expect`
 * cannot see into, and which vitest's `no-conditional-expect` rule flags).
 *
 * @throws {Error} When `fn` does not throw.
 */
export function captureError(fn: () => void): unknown {
  try {
    fn()
  } catch (error) {
    return error
  }

  throw new Error('Expected function to throw')
}

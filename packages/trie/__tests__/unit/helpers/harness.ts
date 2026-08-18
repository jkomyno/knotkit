import {
  type SegmentedTrieEntry,
  type SegmentedTrieFactory,
  type SerializedSegmentedTrie,
  segmentedTrie,
  segmentedTrieCompressed,
} from 'src'

/** Every factory implements the same contract, so every suite runs against each. */
export const factories: [name: string, create: SegmentedTrieFactory][] = [
  ['segmentedTrie', segmentedTrie],
  ['segmentedTrieCompressed', segmentedTrieCompressed],
]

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

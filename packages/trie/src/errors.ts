import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/trie`'s public API.
 */
export const SEGMENTED_TRIE_ERROR_CODES = [
  'INVALID_KEY',
  'INVALID_SEGMENT',
  'INVALID_SHAPE',
  'UNKNOWN_KIND',
  'MISSING_ENTRIES',
  'INVALID_ENTRY',
  'INVALID_VALUE',
  'DUPLICATE_KEY',
] as const

/** A machine-readable error code emitted by `@knotkit/trie`, derived from {@link SEGMENTED_TRIE_ERROR_CODES}. */
export type SegmentedTrieErrorCode = (typeof SEGMENTED_TRIE_ERROR_CODES)[number]

/** Thrown when a caller passes a key that violates a `SegmentedTrie`'s public contract. */
export class SegmentedTrieInvalidInputError extends InvalidInputError<SegmentedTrieErrorCode> {}

/** Thrown when decoding a `SerializedSegmentedTrie` that is malformed or fails validation. */
export class SegmentedTrieParseError extends ParseError<SegmentedTrieErrorCode> {}

import { InvalidInputError, ParseError } from '@knotkit/errors'

/**
 * The canonical, ordered list of machine-readable error codes emitted by
 * `@knotkit/trie`'s public API.
 */
export const SEGMENTED_TRIE_INVALID_INPUT_ERROR_CODES = ['INVALID_KEY', 'INVALID_SEGMENT'] as const

/** Codes carried specifically by {@link SegmentedTrieParseError}. */
export const SEGMENTED_TRIE_PARSE_ERROR_CODES = [
  'INVALID_SEGMENT',
  'INVALID_SHAPE',
  'UNSUPPORTED_SCHEMA_VERSION',
  'UNKNOWN_KIND',
  'MISSING_ENTRIES',
  'INVALID_ENTRY',
  'INVALID_VALUE',
  'DUPLICATE_KEY',
] as const

export type SegmentedTrieInvalidInputErrorCode = (typeof SEGMENTED_TRIE_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `@knotkit/trie`. */
export type SegmentedTrieParseErrorCode = (typeof SEGMENTED_TRIE_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/trie`. */
export type SegmentedTrieErrorCode = SegmentedTrieInvalidInputErrorCode | SegmentedTrieParseErrorCode

/** Every code emitted by `@knotkit/trie`, in stable category order. */
export const SEGMENTED_TRIE_ERROR_CODES: readonly SegmentedTrieErrorCode[] = [
  ...new Set([...SEGMENTED_TRIE_INVALID_INPUT_ERROR_CODES, ...SEGMENTED_TRIE_PARSE_ERROR_CODES]),
]

/** Thrown when a caller passes a key that violates a `SegmentedTrie`'s public contract. */
export class SegmentedTrieInvalidInputError extends InvalidInputError<SegmentedTrieInvalidInputErrorCode> {
  readonly packageName = '@knotkit/trie' as const
}

/** Thrown when decoding a `SerializedSegmentedTrie` that is malformed or fails validation. */
export class SegmentedTrieParseError extends ParseError<SegmentedTrieParseErrorCode> {
  readonly packageName = '@knotkit/trie' as const
}

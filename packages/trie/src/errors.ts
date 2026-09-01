import { InvalidInputError, ParseError } from '@knotkit/errors'

/** Codes carried specifically by {@link TrieInvalidInputError}. */
export const TRIE_INVALID_INPUT_ERROR_CODES = [
  'INVALID_KEY',
  'INVALID_SEGMENT',
  'FOREIGN_STRUCTURE',
  'MISSING_ELEMENT_CODEC',
  'INVALID_CODEC_RESULT',
  'NON_INJECTIVE_CODEC',
  'SERIALIZATION_LIMIT_EXCEEDED',
] as const

/** Codes carried specifically by {@link TrieParseError}. */
export const TRIE_PARSE_ERROR_CODES = [
  'INVALID_SEGMENT',
  'INVALID_SHAPE',
  'UNSUPPORTED_SCHEMA_VERSION',
  'UNKNOWN_KIND',
  'MISSING_ENTRIES',
  'INVALID_ENTRY',
  'INVALID_VALUE',
  'DUPLICATE_KEY',
  'INVALID_MAGIC',
  'UNSUPPORTED_ENVELOPE_VERSION',
  'UNSUPPORTED_PAYLOAD_VERSION',
  'INVALID_SECTION_GEOMETRY',
  'NONZERO_PADDING',
  'MISALIGNED_SECTION',
  'TRUNCATED_PAYLOAD',
  'INVALID_CODEC_RESULT',
  'DECODE_BUDGET_EXCEEDED',
  'UNSTABLE_BUFFER',
  'WRONG_FORMAT',
  'INTEGRITY_MISMATCH',
  'INVALID_PACKAGE_HEADER',
  'MISSING_ELEMENT_CODEC',
] as const

export type TrieInvalidInputErrorCode = (typeof TRIE_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable parse code emitted by `@knotkit/trie`. */
export type TrieParseErrorCode = (typeof TRIE_PARSE_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/trie`. */
export type TrieErrorCode = TrieInvalidInputErrorCode | TrieParseErrorCode

/** Every code emitted by `@knotkit/trie`, in stable category order. */
export const TRIE_ERROR_CODES: readonly TrieErrorCode[] = [
  ...new Set([...TRIE_INVALID_INPUT_ERROR_CODES, ...TRIE_PARSE_ERROR_CODES]),
]

/** Thrown when a caller passes a key that violates a `SegmentedTrie`'s public contract. */
export class TrieInvalidInputError extends InvalidInputError<TrieInvalidInputErrorCode> {
  readonly packageName = '@knotkit/trie' as const
}

/** Thrown when decoding a `SerializedSegmentedTrie` that is malformed or fails validation. */
export class TrieParseError extends ParseError<TrieParseErrorCode> {
  readonly packageName = '@knotkit/trie' as const
}

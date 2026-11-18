import { InvalidInputError, ParseError } from '@knotkit/errors'

/** Codes carried by {@link WordLadderParseError}: a word list this package cannot read. */
export const WORD_LADDER_PARSE_ERROR_CODES = ['PARSE_ERROR'] as const

/**
 * Codes carried by {@link WordLadderInvalidInputError}.
 *
 * `INVALID_DICTIONARY` is a record that breaks a `WordDictionary` invariant.
 * `INVALID_VERTEX` is a vertex handed to a representation that does not have
 * it. `VERTEX_COUNT_MISMATCH` is a hand-built word graph whose adjacency has a
 * different vertex count than its dictionary has words. `UNKNOWN_WORD` is a word a workload was asked
 * to start from or reach that the dictionary does not hold.
 */
export const WORD_LADDER_INVALID_INPUT_ERROR_CODES = [
  'INVALID_DICTIONARY',
  'INVALID_VERTEX',
  'VERTEX_COUNT_MISMATCH',
  'UNKNOWN_WORD',
  'MAX_CAPACITY_EXCEEDED',
] as const

/** A machine-readable parse code emitted by `@knotkit/problem-word-ladder`. */
export type WordLadderParseErrorCode = (typeof WORD_LADDER_PARSE_ERROR_CODES)[number]

/** A machine-readable invalid-input code emitted by `@knotkit/problem-word-ladder`. */
export type WordLadderInvalidInputErrorCode = (typeof WORD_LADDER_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/problem-word-ladder`. */
export type WordLadderErrorCode = WordLadderParseErrorCode | WordLadderInvalidInputErrorCode

/** Every code emitted by `@knotkit/problem-word-ladder`, in stable category order. */
export const WORD_LADDER_ERROR_CODES: readonly WordLadderErrorCode[] = [
  ...new Set([...WORD_LADDER_INVALID_INPUT_ERROR_CODES, ...WORD_LADDER_PARSE_ERROR_CODES]),
]

/**
 * Thrown when a word list is not one word per line, all of the same length,
 * lowercase `a` to `z`, and distinct. The whole list is rejected rather than
 * trimmed, because a silently shortened dictionary changes every ladder.
 */
export class WordLadderParseError extends ParseError<WordLadderParseErrorCode> {
  readonly packageName = '@knotkit/problem-word-ladder' as const
}

/** Thrown when a workload or a representation is handed a word, vertex, dictionary, or graph outside its contract. */
export class WordLadderInvalidInputError extends InvalidInputError<WordLadderInvalidInputErrorCode> {
  readonly packageName = '@knotkit/problem-word-ladder' as const
}

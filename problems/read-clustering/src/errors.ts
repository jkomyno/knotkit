import { InvalidInputError, ParseError } from '@knotkit/errors'

/** Codes carried by {@link ReadClusteringParseError}: FASTQ text this package cannot read. */
export const READ_CLUSTERING_PARSE_ERROR_CODES = ['PARSE_ERROR'] as const

/**
 * Codes carried by {@link ReadClusteringInvalidInputError}.
 *
 * `INVALID_READ` is a read whose sequence is not uppercase `A`, `C`, `G`, and `T`, or whose quality string has
 * another length or a character outside Phred+33. `INVALID_OPTIONS` is a k-mer length, window length, or threshold
 * outside its documented range.
 */
export const READ_CLUSTERING_INVALID_INPUT_ERROR_CODES = ['INVALID_READ', 'INVALID_OPTIONS'] as const

/** A machine-readable parse code emitted by `@knotkit/problem-read-clustering`. */
export type ReadClusteringParseErrorCode = (typeof READ_CLUSTERING_PARSE_ERROR_CODES)[number]

/** A machine-readable invalid-input code emitted by `@knotkit/problem-read-clustering`. */
export type ReadClusteringInvalidInputErrorCode = (typeof READ_CLUSTERING_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/problem-read-clustering`. */
export type ReadClusteringErrorCode = ReadClusteringParseErrorCode | ReadClusteringInvalidInputErrorCode

/** Every code emitted by `@knotkit/problem-read-clustering`, in stable category order. */
export const READ_CLUSTERING_ERROR_CODES: readonly ReadClusteringErrorCode[] = [
  ...READ_CLUSTERING_INVALID_INPUT_ERROR_CODES,
  ...READ_CLUSTERING_PARSE_ERROR_CODES,
]

/** Thrown when FASTQ text is not a sequence of four-line records with matching sequence and quality lengths. */
export class ReadClusteringParseError extends ParseError<ReadClusteringParseErrorCode> {
  readonly packageName = '@knotkit/problem-read-clustering' as const
}

/** Thrown when a read or a clustering option breaks its documented contract. */
export class ReadClusteringInvalidInputError extends InvalidInputError<ReadClusteringInvalidInputErrorCode> {
  readonly packageName = '@knotkit/problem-read-clustering' as const
}

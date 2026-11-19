import { ReadClusteringInvalidInputError, ReadClusteringParseError } from '../errors'
import type { SequencingRead } from '../reads'

/**
 * The package's one place for caller-input bounds and their messages, so a base rule, a quality rule, or an option range
 * is written once and cannot drift between the FASTQ parser, the minimizer scan, and the clustering loop.
 */

/** The longest k-mer whose two-bit code fits a 30-bit unsigned integer. */
export const MAX_KMER_LENGTH = 15

const BASES = /^[ACGT]+$/
const FIRST_PHRED = 33
const LAST_PHRED = 126

/** The first reason a read breaks the read rules, or `undefined` when it follows them. */
function readFault(read: SequencingRead): string | undefined {
  if (read === null || typeof read !== 'object') {
    return 'is not a read record'
  }
  const { sequence, quality } = read
  if (typeof sequence !== 'string' || !BASES.test(sequence)) {
    return 'has a sequence that is not one or more uppercase A, C, G, and T'
  }
  if (typeof quality !== 'string' || quality.length !== sequence.length) {
    return `has ${typeof quality === 'string' ? quality.length : 'no'} quality characters for ${sequence.length} bases`
  }
  for (let i = 0; i < quality.length; i += 1) {
    const code = quality.charCodeAt(i)
    if (code < FIRST_PHRED || code > LAST_PHRED) {
      return `has quality character code ${code} at offset ${i}, outside Phred+33`
    }
  }
  return undefined
}

/** Reject a parsed FASTQ record with a diagnostic naming its first line. */
export function assertParsedRead(read: SequencingRead, line: number): void {
  const fault = readFault(read)
  if (fault !== undefined) {
    throw new ReadClusteringParseError('PARSE_ERROR', `The record starting on line ${line} ${fault}`)
  }
}

/** Reject a read a caller assembled by hand, naming its position in the input. */
export function assertReads(reads: readonly SequencingRead[]): void {
  for (let index = 0; index < reads.length; index += 1) {
    const fault = readFault(reads[index])
    if (fault !== undefined) {
      throw new ReadClusteringInvalidInputError('INVALID_READ', `Read ${index} ${fault}`)
    }
  }
}

function invalidOptions(message: string): ReadClusteringInvalidInputError {
  return new ReadClusteringInvalidInputError('INVALID_OPTIONS', message)
}

/** Reject a k-mer and window length pair the two-bit scan cannot serve. */
export function assertWindow(kmerLength: number, windowLength: number): void {
  if (!Number.isSafeInteger(kmerLength) || kmerLength < 1 || kmerLength > MAX_KMER_LENGTH) {
    throw invalidOptions(`kmerLength must be an integer in 1 … ${MAX_KMER_LENGTH}, received ${String(kmerLength)}`)
  }
  if (!Number.isSafeInteger(windowLength) || windowLength < kmerLength) {
    throw invalidOptions(
      `windowLength must be an integer of at least kmerLength (${kmerLength}), received ${String(windowLength)}`,
    )
  }
}

/** Reject a threshold that is not a finite number in the closed unit interval. */
export function assertFraction(name: string, value: number): void {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
    throw invalidOptions(`${name} must be a number in 0 … 1, received ${String(value)}`)
  }
}

/** Reject a minimum shared-minimizer count that is not a positive integer. */
export function assertMinimumShared(value: number): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw invalidOptions(`minimumSharedMinimizers must be a positive integer, received ${String(value)}`)
  }
}

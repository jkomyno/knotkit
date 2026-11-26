import type { ClusterOptions } from '../cluster-reads'
import { ReadClusteringInvalidInputError, ReadClusteringParseError } from '../errors'
import type { SequencingRead } from '../reads'

/** The longest k-mer whose two-bit code fits a 30-bit unsigned integer. */
const MAX_KMER_LENGTH = 15

const BASES = /^[ACGT]+$/
export const FIRST_PHRED = 33
export const LAST_PHRED = 126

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

export function assertParsedRead(read: SequencingRead, line: number): void {
  const fault = readFault(read)

  if (fault !== undefined) {
    throw new ReadClusteringParseError('PARSE_ERROR', `The record starting on line ${line} ${fault}`)
  }
}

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

function assertFraction(
  name: 'minimumSharedFraction' | 'mappedFraction' | 'minimumGapProbability',
  value: number,
): void {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
    throw invalidOptions(`${name} must be a number in 0 … 1, received ${String(value)}`)
  }
}

export function assertClusterOptions(options: ClusterOptions): void {
  assertWindow(options.kmerLength, options.windowLength)

  if (!Number.isSafeInteger(options.minimumSharedMinimizers) || options.minimumSharedMinimizers < 1) {
    throw invalidOptions(
      `minimumSharedMinimizers must be a positive integer, received ${String(options.minimumSharedMinimizers)}`,
    )
  }

  assertFraction('minimumSharedFraction', options.minimumSharedFraction)
  assertFraction('mappedFraction', options.mappedFraction)
  assertFraction('minimumGapProbability', options.minimumGapProbability)
}

import { ReadClusteringParseError } from './errors'
import { assertParsedRead } from './internal/validation'

/** One sequenced read: its name, its bases, and one Phred+33 quality character per base. */
export interface SequencingRead {
  /** The record name without the leading `@`, up to the first whitespace. */
  readonly name: string
  /** Uppercase `A`, `C`, `G`, and `T` only. */
  readonly sequence: string
  /** One Phred+33 character per base. */
  readonly quality: string
}

/**
 * Read four-line FASTQ records: `@name`, bases, `+`, qualities. Blank lines between records and a trailing newline
 * are accepted; wrapped sequence lines are not.
 *
 * `O(n)` in the text length.
 *
 * @throws {ReadClusteringParseError} With `PARSE_ERROR` for a record that is not four lines, does not start with `@`
 * and `+`, holds a base other than `A`, `C`, `G`, or `T`, or has a quality line of another length or outside
 * Phred+33.
 */
export function parseFastq(text: string): SequencingRead[] {
  const lines = text.split(/\r?\n/)
  const reads: SequencingRead[] = []
  let line = 0
  while (line < lines.length) {
    if (lines[line] === '') {
      line += 1
      continue
    }
    const name = /^@(\S+)/.exec(lines[line])?.[1]
    const separator = lines[line + 2]
    if (name === undefined) {
      throw new ReadClusteringParseError('PARSE_ERROR', `Line ${line + 1} must start a record with @name`)
    }
    if (separator === undefined || lines[line + 3] === undefined) {
      throw new ReadClusteringParseError('PARSE_ERROR', `The record starting on line ${line + 1} is not four lines`)
    }
    if (!separator.startsWith('+')) {
      throw new ReadClusteringParseError('PARSE_ERROR', `Line ${line + 3} must be the + separator`)
    }
    const read: SequencingRead = {
      name,
      sequence: lines[line + 1],
      quality: lines[line + 3],
    }
    assertParsedRead(read, line + 1)
    reads.push(read)
    line += 4
  }
  return reads
}

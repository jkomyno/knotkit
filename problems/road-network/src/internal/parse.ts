import { RoadNetworkParseError } from '../errors'

/**
 * A line-oriented scanner over the DIMACS shortest-path `.gr` text format.
 *
 * Reads character codes off the source string rather than splitting it. The
 * large vendored graph is 733 846 edge lines, and splitting would allocate one
 * string per line plus one per token before any of it is validated.
 *
 * A call to {@link DimacsScanner.nextLine} stops at the first line that is
 * neither blank nor a `c` comment, consumes its first character, and reports
 * that character's code as {@link DimacsScanner.keyword}. That record tag is
 * one character followed by a separator, so `psp 2 1` and `a1 2 5` are
 * rejected rather than read as `p sp 2 1` and `a 1 2 5`. Every other reader
 * stays inside the current line, so a missing token is reported against the
 * line that should have carried it instead of silently taking the next line's.
 *
 * Stateful, so it is a factory over closure state.
 */
export interface DimacsScanner {
  /** 1-based line number of the line most recently reached by {@link nextLine}. */
  readonly line: number
  /** First character code of the current line, already consumed, or `0` at end of input. */
  readonly keyword: number
  /** How many characters of the text follow the current line and its line break. */
  readonly remainingLength: number
  /**
   * Move to the next line that carries a token, or report the end of input.
   *
   * @returns `true` when a line was reached, `false` at the end of input.
   *
   * @throws {RoadNetworkParseError} With code `PARSE_ERROR` when the line's
   * record tag runs straight into the next field.
   */
  readonly nextLine: () => boolean
  /**
   * Read the whitespace-delimited word at the cursor and advance past it.
   *
   * @throws {RoadNetworkParseError} With code `PARSE_ERROR` when the line has
   * no word left, or when the word runs to the end of the input.
   */
  readonly nextWord: () => string
  /**
   * Read the next signed decimal integer on the current line and advance past
   * it.
   *
   * @throws {RoadNetworkParseError} With code `PARSE_ERROR` when the line has
   * no integer left, or when the token is not a bare signed decimal integer.
   */
  readonly nextInteger: () => number
  /**
   * Consume trailing whitespace and reject anything else left on the line.
   *
   * @throws {RoadNetworkParseError} With code `PARSE_ERROR` when the line
   * carries a token past the ones the caller read.
   */
  readonly expectLineEnd: () => void
}

const CHAR_TAB = 9
const CHAR_NEWLINE = 10
const CHAR_CARRIAGE_RETURN = 13
const CHAR_SPACE = 32
const CHAR_PLUS = 43
const CHAR_MINUS = 45
const CHAR_ZERO = 48
const CHAR_NINE = 57
const CHAR_C = 99

function isWhitespace(code: number): boolean {
  return code === CHAR_SPACE || code === CHAR_NEWLINE || code === CHAR_CARRIAGE_RETURN || code === CHAR_TAB
}

function isDigit(code: number): boolean {
  return code >= CHAR_ZERO && code <= CHAR_NINE
}

/** Create a {@link DimacsScanner} over `text`. */
export function dimacsScanner(text: string): DimacsScanner {
  const length = text.length

  let position = 0
  let lineEnd = 0
  let nextStart = 0
  let line = 0
  let keyword = 0

  /** Consume the whitespace between the cursor and the next token, without passing the line end. */
  function skipSpaces(): void {
    while (position < lineEnd && isWhitespace(text.charCodeAt(position))) {
      position += 1
    }
  }

  return {
    get line(): number {
      return line
    },

    get keyword(): number {
      return keyword
    },

    get remainingLength(): number {
      return Math.max(0, length - nextStart)
    },

    nextLine: (): boolean => {
      while (nextStart < length) {
        const candidateEnd = text.indexOf('\n', nextStart)
        const end = candidateEnd === -1 ? length : candidateEnd

        line += 1

        let start = nextStart

        while (start < end && isWhitespace(text.charCodeAt(start))) {
          start += 1
        }

        nextStart = end + 1

        if (start === end || text.charCodeAt(start) === CHAR_C) {
          continue
        }

        keyword = text.charCodeAt(start)
        position = start + 1
        lineEnd = end

        if (position < lineEnd && !isWhitespace(text.charCodeAt(position))) {
          while (position < lineEnd && !isWhitespace(text.charCodeAt(position))) {
            position += 1
          }

          throw new RoadNetworkParseError(
            'PARSE_ERROR',
            `Expected a separator after the record tag on line ${line}, found "${text.slice(start, position)}"`,
          )
        }

        return true
      }

      keyword = 0
      position = length
      lineEnd = length
      return false
    },

    nextWord: (): string => {
      skipSpaces()

      if (position >= lineEnd) {
        throw new RoadNetworkParseError('PARSE_ERROR', `Expected a word on line ${line}, found the end of the line`)
      }

      const start = position

      while (position < lineEnd && !isWhitespace(text.charCodeAt(position))) {
        position += 1
      }

      return text.slice(start, position)
    },

    nextInteger: (): number => {
      skipSpaces()

      if (position >= lineEnd) {
        throw new RoadNetworkParseError('PARSE_ERROR', `Expected an integer on line ${line}, found the end of the line`)
      }

      const start = position
      const sign = text.charCodeAt(position)

      if (sign === CHAR_MINUS || sign === CHAR_PLUS) {
        position += 1
      }

      const digitsStart = position

      let magnitude = 0

      while (position < lineEnd && isDigit(text.charCodeAt(position))) {
        magnitude = magnitude * 10 + (text.charCodeAt(position) - CHAR_ZERO)
        position += 1
      }

      // A token is only an integer when it has at least one digit and ends at a
      // separator: `4.5`, `12a`, and a bare `-` are rejected here rather than
      // silently truncated to `4`, `12`, and `0`.
      const hasDigits = position > digitsStart
      const endsCleanly = position >= lineEnd || isWhitespace(text.charCodeAt(position))

      if (!hasDigits || !endsCleanly) {
        while (position < lineEnd && !isWhitespace(text.charCodeAt(position))) {
          position += 1
        }

        throw new RoadNetworkParseError(
          'PARSE_ERROR',
          `Expected an integer on line ${line}, found "${text.slice(start, position)}"`,
        )
      }

      if (!Number.isSafeInteger(magnitude)) {
        throw new RoadNetworkParseError('PARSE_ERROR', `Integer on line ${line} exceeds the safe integer range`)
      }

      return sign === CHAR_MINUS ? -magnitude : magnitude
    },

    expectLineEnd: (): void => {
      skipSpaces()

      if (position < lineEnd) {
        throw new RoadNetworkParseError(
          'PARSE_ERROR',
          `Unexpected token on line ${line} after the ones this line declares: "${text.slice(position, lineEnd).trim()}"`,
        )
      }
    },
  }
}

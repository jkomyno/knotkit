import { MstParseError } from '../errors'

/**
 * A forward-only scanner over whitespace-separated signed decimal integers.
 *
 * Reads character codes straight off the source string rather than
 * `split`ting it and mapping `Number` over the pieces. At 2.3 MB per graph
 * the tokenizer dominates parsing, and the split-and-map shape allocates one
 * string per token — hundreds of thousands of them — which shows up as GC
 * pressure inside a benchmark process that is supposed to be measuring
 * something else.
 *
 * Whitespace is any run of spaces, tabs, carriage returns, and newlines, so
 * `\r\n` line endings, trailing newlines, and repeated separators all scan
 * identically. Stateful, so it is a factory over closure state.
 */
export interface IntegerScanner {
  /** 1-based line number of the token most recently read, for error messages. */
  readonly line: number
  /** Return `true` when at least one more token remains. */
  hasNext(): boolean
  /**
   * Read the next integer and advance past it.
   *
   * @throws {MstParseError} With code `PARSE_ERROR` when the input is
   * exhausted, or when the next token is not a bare signed decimal integer.
   */
  next(): number
}

const CHAR_TAB = 9
const CHAR_NEWLINE = 10
const CHAR_CARRIAGE_RETURN = 13
const CHAR_SPACE = 32
const CHAR_PLUS = 43
const CHAR_MINUS = 45
const CHAR_ZERO = 48
const CHAR_NINE = 57

function isWhitespace(code: number): boolean {
  return code === CHAR_SPACE || code === CHAR_NEWLINE || code === CHAR_CARRIAGE_RETURN || code === CHAR_TAB
}

function isDigit(code: number): boolean {
  return code >= CHAR_ZERO && code <= CHAR_NINE
}

/** Create an {@link IntegerScanner} over `text`. */
export function integerScanner(text: string): IntegerScanner {
  const length = text.length
  let cursor = 0
  let line = 1

  /** Advance past whitespace, counting newlines, and stop at the next token or the end. */
  function skipWhitespace(): void {
    while (cursor < length) {
      const code = text.charCodeAt(cursor)

      if (!isWhitespace(code)) {
        return
      }

      if (code === CHAR_NEWLINE) {
        line += 1
      }

      cursor += 1
    }
  }

  return {
    get line(): number {
      return line
    },

    hasNext(): boolean {
      skipWhitespace()
      return cursor < length
    },

    next(): number {
      skipWhitespace()

      if (cursor >= length) {
        throw new MstParseError('PARSE_ERROR', `Unexpected end of input while reading an integer on line ${line}`)
      }

      const start = cursor
      const sign = text.charCodeAt(cursor)

      if (sign === CHAR_MINUS || sign === CHAR_PLUS) {
        cursor += 1
      }

      const digitsStart = cursor

      let magnitude = 0
      while (cursor < length && isDigit(text.charCodeAt(cursor))) {
        magnitude = magnitude * 10 + (text.charCodeAt(cursor) - CHAR_ZERO)
        cursor += 1
      }

      // A token is only an integer when it has at least one digit and ends at
      // a separator: `4.5`, `12a`, and a bare `-` are all rejected here rather
      // than silently truncating to `4`, `12`, and `0`.
      const hasDigits = cursor > digitsStart
      const endsCleanly = cursor >= length || isWhitespace(text.charCodeAt(cursor))

      if (!hasDigits || !endsCleanly) {
        while (cursor < length && !isWhitespace(text.charCodeAt(cursor))) {
          cursor += 1
        }

        throw new MstParseError(
          'PARSE_ERROR',
          `Expected an integer on line ${line}, found "${text.slice(start, cursor)}"`,
        )
      }

      if (!Number.isSafeInteger(magnitude)) {
        throw new MstParseError('PARSE_ERROR', `Integer on line ${line} exceeds the safe integer range`)
      }

      return sign === CHAR_MINUS ? -magnitude : magnitude
    },
  }
}

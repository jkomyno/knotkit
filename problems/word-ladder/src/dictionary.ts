import { WordLadderParseError } from './errors'

/**
 * A word list and the id lookup every workload needs.
 *
 * Vertex `i` of every representation is `words[i]`, so the dictionary fixes the
 * numbering a graph is built over. Word length is a property of the whole list,
 * not of one word: two words can only be one letter apart if they are the same
 * length.
 *
 * The words are copied from the parsed text and never mutated, and the record
 * is frozen so a caller cannot renumber words behind a graph built over them.
 * `parseWords` is the one producer here; a record assembled by hand has to hold
 * the same invariants, and the representations check them.
 */
export interface WordDictionary {
  /** Every word, indexed by vertex id. */
  readonly words: readonly string[]
  /** How many words the dictionary holds. */
  readonly size: number
  /** How many letters every word has. */
  readonly wordLength: number
  /** Whether `word` is in the dictionary. Total: `false` for anything that is not a stored word. */
  readonly has: (word: string) => boolean
  /** The vertex id of `word`, or `-1` when it is absent. */
  readonly indexOf: (word: string) => number
}

const LETTERS_ONLY = /^[a-z]+$/

/**
 * Read one lowercase word per line, the shape of the vendored
 * `sgb-words.txt`, into a dictionary.
 *
 * Blank lines are skipped, including a trailing newline, and a diagnostic names
 * the line of the source text rather than the ordinal of the words read so far.
 * Everything else is rejected rather than repaired: a mixed-length list, a word
 * with a character outside `a` to `z`, or a repeated word changes the numbering
 * or the answers, and a silently shortened dictionary would make every measured
 * ladder a measurement of the wrong graph.
 *
 * Runs in `O(total characters)` time and allocates one `Map` of the words.
 *
 * @throws {WordLadderParseError} With code `PARSE_ERROR` for an empty list, a
 * word that is not lowercase `a` to `z`, a word of a different length than the
 * first, or a repeated word.
 *
 * @example
 * ```ts
 * const dictionary = parseWords('cat\ncot\ndog\n')
 * dictionary.size // 3
 * dictionary.wordLength // 3
 * ```
 */
export function parseWords(text: string): WordDictionary {
  const lines = text.split(/\r?\n/)
  const words: string[] = []
  const lineOf: number[] = []
  const seen = new Map<string, number>()
  let wordLength = 0
  let firstLine = 0

  for (let index = 0; index < lines.length; index += 1) {
    const word = lines[index]
    const line = index + 1

    if (word.length === 0) continue

    if (words.length === 0) {
      wordLength = word.length
      firstLine = line
    }

    if (!LETTERS_ONLY.test(word)) {
      throw new WordLadderParseError('PARSE_ERROR', `Line ${line} holds "${word}", which is not lowercase a to z`)
    }

    if (word.length !== wordLength) {
      throw new WordLadderParseError(
        'PARSE_ERROR',
        `Line ${line} holds a ${word.length}-letter word, but line ${firstLine} holds a ${wordLength}-letter one`,
      )
    }

    const earlier = seen.get(word)

    if (earlier !== undefined) {
      throw new WordLadderParseError(
        'PARSE_ERROR',
        `Line ${line} repeats "${word}", first read on line ${lineOf[earlier]}`,
      )
    }

    seen.set(word, words.length)
    words.push(word)
    lineOf.push(line)
  }

  if (words.length === 0) {
    throw new WordLadderParseError('PARSE_ERROR', 'Expected at least one word, one per line')
  }

  const frozen = Object.freeze(words)

  return Object.freeze({
    words: frozen,
    size: frozen.length,
    wordLength,
    has: (word: string): boolean => seen.has(word),
    indexOf: (word: string): number => seen.get(word) ?? -1,
  })
}

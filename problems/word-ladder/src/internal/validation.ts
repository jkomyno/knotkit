import type { WordDictionary } from '../dictionary'
import { WordLadderInvalidInputError, WordLadderParseError } from '../errors'
import type { WordGraph } from '../word-graph'

/**
 * The package's one place for caller-input bounds and their messages, so a
 * word rule, a vertex range, a word count, or a missing word is written once
 * and cannot drift between the parser, a representation, and a workload.
 *
 * `WordDictionary` is an exported interface, so a record a caller assembles by
 * hand arrives here as untrusted input and is checked, the way `@knotkit/graph`
 * checks the flags and vertex count of a hand-written `Adjacency`.
 */

/** Render a rejected value for a message without stringifying an object graph. */
function describe(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) {
    return String(value)
  }

  return typeof value
}

/** Every character a word may hold. It excludes the `_` a wildcard key masks a letter with. */
const LOWERCASE_WORD = /^[a-z]+$/

/** The first word of a list that breaks a dictionary rule, and why. */
type WordFault =
  | { readonly reason: 'not-lowercase'; readonly index: number }
  | { readonly reason: 'wrong-length'; readonly index: number }
  | { readonly reason: 'repeated'; readonly index: number; readonly earlier: number }

/**
 * The word rules, written once for the parser and for a hand-built record:
 * every word is lowercase `a` to `z`, `wordLength` letters long, and distinct.
 *
 * Fills `ids` with each word's position as it goes and stops at the first word
 * that breaks a rule, checking content, then length, then repetition, so the
 * two callers below report the same word for the same list.
 */
function indexWords(words: readonly unknown[], wordLength: number, ids: Map<string, number>): WordFault | undefined {
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]

    if (typeof word !== 'string' || !LOWERCASE_WORD.test(word)) return { reason: 'not-lowercase', index }
    if (word.length !== wordLength) return { reason: 'wrong-length', index }

    const earlier = ids.get(word)

    if (earlier !== undefined) return { reason: 'repeated', index, earlier }

    ids.set(word, index)
  }

  return undefined
}

/**
 * The id of every word read from a text, rejecting a list that breaks a word
 * rule with a diagnostic that names the source line rather than the vertex.
 *
 * `lines[i]` is the 1-based line `words[i]` was read from, and the first word
 * fixes the length every other word must have.
 */
export function indexParsedWords(words: readonly string[], lines: readonly number[]): Map<string, number> {
  if (words.length === 0) {
    throw new WordLadderParseError('PARSE_ERROR', 'Expected at least one word, one per line')
  }

  const ids = new Map<string, number>()
  const wordLength = words[0].length
  const fault = indexWords(words, wordLength, ids)

  if (fault === undefined) return ids

  const word = words[fault.index]
  const line = lines[fault.index]

  switch (fault.reason) {
    case 'not-lowercase':
      throw new WordLadderParseError('PARSE_ERROR', `Line ${line} holds "${word}", which is not lowercase a to z`)
    case 'wrong-length':
      throw new WordLadderParseError(
        'PARSE_ERROR',
        `Line ${line} holds a ${word.length}-letter word, but line ${lines[0]} holds a ${wordLength}-letter one`,
      )
    case 'repeated':
      throw new WordLadderParseError(
        'PARSE_ERROR',
        `Line ${line} repeats "${word}", first read on line ${lines[fault.earlier]}`,
      )
  }
}

/**
 * Reject a record that breaks a `WordDictionary` invariant: `size` is the word
 * count, there is at least one word, every word passes the rules
 * `parseWords` applies, and `indexOf` and `has` answer every stored word with
 * its own vertex.
 *
 * `O(n · wordLength)`, the same order as building any representation over the
 * words.
 */
export function assertDictionary(dictionary: WordDictionary, operation: string): WordDictionary {
  if (dictionary === null || typeof dictionary !== 'object' || !Array.isArray(dictionary.words)) {
    throw new WordLadderInvalidInputError(
      'INVALID_DICTIONARY',
      `${operation} requires a dictionary record with a words array, received ${describe(dictionary)}`,
    )
  }

  const { words, size, wordLength } = dictionary

  if (words.length !== size) {
    throw new WordLadderInvalidInputError(
      'INVALID_DICTIONARY',
      `${operation} received a dictionary declaring ${describe(size)} words and holding ${words.length}`,
    )
  }

  if (size === 0) {
    throw new WordLadderInvalidInputError('INVALID_DICTIONARY', `${operation} requires at least one word`)
  }

  const fault = indexWords(words, wordLength, new Map<string, number>())

  if (fault !== undefined) {
    const word: unknown = words[fault.index]

    switch (fault.reason) {
      case 'not-lowercase':
        throw new WordLadderInvalidInputError(
          'INVALID_DICTIONARY',
          `${operation} requires every word to be lowercase a to z, found ${typeof word === 'string' ? `"${word}"` : describe(word)} at vertex ${fault.index}`,
        )
      case 'wrong-length':
        throw new WordLadderInvalidInputError(
          'INVALID_DICTIONARY',
          `${operation} requires every word to have ${describe(wordLength)} letters, found "${String(word)}" at vertex ${fault.index}`,
        )
      case 'repeated':
        throw new WordLadderInvalidInputError(
          'INVALID_DICTIONARY',
          `${operation} requires distinct words, found "${String(word)}" at vertices ${fault.earlier} and ${fault.index}`,
        )
    }
  }

  for (let vertex = 0; vertex < size; vertex += 1) {
    const word = words[vertex]

    if (dictionary.indexOf(word) !== vertex || !dictionary.has(word)) {
      throw new WordLadderInvalidInputError(
        'INVALID_DICTIONARY',
        `${operation} requires indexOf and has to answer "${word}" with vertex ${vertex}`,
      )
    }
  }

  return dictionary
}

/** Reject any value that is not a vertex of a dictionary with `vertexCount` vertices. */
export function assertVertex(vertex: unknown, vertexCount: number, operation: string): number {
  if (typeof vertex !== 'number' || !Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
    throw new WordLadderInvalidInputError(
      'INVALID_VERTEX',
      vertexCount === 0
        ? `${operation} received vertex ${describe(vertex)}, but the dictionary is empty`
        : `${operation} requires a vertex in 0 … ${vertexCount - 1}, received ${describe(vertex)}`,
    )
  }

  return vertex
}

/** The vertex id of `word`, rejecting a word the dictionary does not hold. */
export function requireWord(dictionary: WordDictionary, word: string, operation: string): number {
  const vertex = dictionary.indexOf(word)

  if (vertex < 0) {
    throw new WordLadderInvalidInputError(
      'UNKNOWN_WORD',
      `${operation} received ${typeof word === 'string' ? `"${word}"` : describe(word)}, which the ${dictionary.size}-word dictionary does not hold`,
    )
  }

  return vertex
}

/**
 * Reject a word graph whose adjacency does not number its dictionary's words.
 *
 * Every factory in `WORD_GRAPH_LAYOUTS` binds the two at construction, so this
 * guards a `WordGraph` record assembled by hand: a workload names words through
 * `dictionary` and asks `adjacency` by vertex id, and an adjacency of another
 * size indexes words that are not there.
 */
export function requireNumberedGraph(graph: WordGraph, operation: string): void {
  const { adjacency, dictionary } = graph

  if (adjacency.vertexCount !== dictionary.size) {
    throw new WordLadderInvalidInputError(
      'VERTEX_COUNT_MISMATCH',
      `${operation} received a graph of ${adjacency.vertexCount} vertices over a dictionary of ${dictionary.size} words`,
    )
  }
}

/** Allocate a key per word position. The numeric key is at most the number of positions minus one. */
export function allocateWildcardKeys(count: number): Uint16Array | Uint32Array {
  if (count > 0xffffffff) {
    throw new WordLadderInvalidInputError('MAX_CAPACITY_EXCEEDED', 'Wildcard postings exceed the 32-bit offset limit')
  }

  try {
    return count <= 0x10000 ? new Uint16Array(count) : new Uint32Array(count)
  } catch (cause) {
    if (!(cause instanceof RangeError)) throw cause
    throw new WordLadderInvalidInputError('MAX_CAPACITY_EXCEEDED', 'Cannot allocate the wildcard key table')
  }
}

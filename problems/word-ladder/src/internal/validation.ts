import type { Adjacency } from '@knotkit/graph'
import type { WordDictionary } from '../dictionary'
import { WordLadderInvalidInputError } from '../errors'

/**
 * The package's one place for caller-input bounds and their messages, so a
 * vertex range, a word count, or a missing word is written once and cannot
 * drift between a representation and a workload.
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

/** Reject a word list whose words are not the length it claims, or whose size is not its word count. */
export function assertDictionary(dictionary: WordDictionary, operation: string): WordDictionary {
  const { words, size, wordLength } = dictionary

  if (words.length !== size) {
    throw new WordLadderInvalidInputError(
      'INVALID_DICTIONARY',
      `${operation} received a dictionary declaring ${size} words and holding ${words.length}`,
    )
  }

  for (let vertex = 0; vertex < words.length; vertex += 1) {
    const word = words[vertex]

    if (typeof word !== 'string' || word.length !== wordLength) {
      throw new WordLadderInvalidInputError(
        'INVALID_DICTIONARY',
        `${operation} requires every word to have ${wordLength} letters, found ${describe(word)} at vertex ${vertex}`,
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
 * Reject a graph whose vertex count is not the dictionary's word count.
 *
 * A workload names words and asks the graph by vertex id, so the two records
 * must number the same words. Nothing in an `Adjacency` says which dictionary
 * it was built from, and the count is the one mismatch worth catching: a graph
 * over another dictionary of the same size still answers a ladder of the right
 * length, but a graph of a different size indexes words that are not there.
 */
export function requireSameGraph(dictionary: WordDictionary, adjacency: Adjacency, operation: string): void {
  if (adjacency.vertexCount !== dictionary.size) {
    throw new WordLadderInvalidInputError(
      'VERTEX_COUNT_MISMATCH',
      `${operation} received a graph of ${adjacency.vertexCount} vertices over a dictionary of ${dictionary.size} words`,
    )
  }
}

import type { WordDictionary } from '../dictionary'
import { WordLadderInvalidInputError } from '../errors'

/**
 * The package's one place for caller-input bounds and their messages, so a
 * vertex range or a missing word is written once and cannot drift between a
 * representation and a workload.
 */

/** Reject any value that is not a vertex of a dictionary with `vertexCount` vertices. */
export function assertVertex(vertex: unknown, vertexCount: number, operation: string): number {
  if (typeof vertex !== 'number' || !Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
    throw new WordLadderInvalidInputError(
      'INVALID_VERTEX',
      vertexCount === 0
        ? `${operation} received vertex ${String(vertex)}, but the dictionary is empty`
        : `${operation} requires a vertex in 0 … ${vertexCount - 1}, received ${String(vertex)}`,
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
      `${operation} received "${word}", which the ${dictionary.size}-word dictionary does not hold`,
    )
  }

  return vertex
}

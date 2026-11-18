import type { Adjacency, GraphEdgeTuple } from '@knotkit/graph'
import type { invertedIndex } from '@knotkit/inverted-index'
import type { WordDictionary } from '../dictionary'
import { WordLadderInvalidInputError } from '../errors'
import { allocateWildcardKeys } from './validation'

/** The two ways a word graph consumes its wildcard index. */
export interface WildcardBuckets {
  readonly forEachNeighbor: Adjacency['forEachNeighbor']
  readonly edges: () => Generator<GraphEdgeTuple, void, undefined>
}

/** Pattern keys are ordinal numbers in first-seen order. Some engines limit Map size below the ID limit. */
function internPattern(patterns: Map<string, number>, pattern: string): number {
  const known = patterns.get(pattern)
  if (known !== undefined) return known

  const key = patterns.size
  try {
    patterns.set(pattern, key)
  } catch (cause) {
    if (!(cause instanceof RangeError)) throw cause
    throw new WordLadderInvalidInputError('MAX_CAPACITY_EXCEEDED', 'Cannot grow the wildcard pattern table')
  }
  return key
}

/** The mask dictionary is needed only while assigning numeric keys. */
function indexWords(dictionary: WordDictionary, build: typeof invertedIndex) {
  const { words, wordLength } = dictionary
  const rowOf = allocateWildcardKeys(words.length * wordLength)
  const patterns = new Map<string, number>()

  const index = build(words, (word, vertex) => {
    const start = vertex * wordLength

    for (let position = 0; position < wordLength; position += 1) {
      const pattern = word.slice(0, position) + '_' + word.slice(position + 1)
      rowOf[start + position] = internPattern(patterns, pattern)
    }

    return rowOf.subarray(start, start + wordLength)
  })

  return { index, rowOf }
}

/** Every pair in a posting list differs only in the masked character. */
export function wildcardBuckets(dictionary: WordDictionary, build: typeof invertedIndex): WildcardBuckets {
  const { index, rowOf } = indexWords(dictionary, build)
  const { wordLength } = dictionary

  return {
    forEachNeighbor(vertex, visit) {
      const start = vertex * wordLength
      index.forEachAny(rowOf.subarray(start, start + wordLength), (id) => {
        if (id !== vertex) visit(id, 1)
      })
    },
    *edges() {
      // A lowercase alphabet bounds the reusable scratch row at 26 IDs.
      const members: number[] = []

      for (const [, postings] of index) {
        members.length = 0
        for (const id of postings) members.push(id)
        for (let left = 0; left < members.length; left += 1) {
          for (let right = left + 1; right < members.length; right += 1) yield [members[left], members[right]]
        }
      }
    },
  }
}

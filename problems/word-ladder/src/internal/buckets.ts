import type { WordDictionary } from '../dictionary'

/**
 * The wildcard index a word graph can be walked without storing its edges.
 *
 * Masking one position of a word leaves a key such as `w_rds`, and every word
 * filed under that key matches the masked word everywhere else. Two words are
 * one letter apart exactly when they share a key, so a bucket's members are the
 * only candidate neighbors of its owner.
 *
 * This is an index over words, not a list of edges. A stored layout pays it
 * too, then materialises the edges as well, which is what makes the two build
 * costs comparable.
 */
export interface WildcardBuckets {
  /** The bucket of one position of one vertex, read as `rowOf[vertex * wordLength + position]`. */
  readonly rowOf: Int32Array
  /**
   * One row per bucket, each holding the vertex ids filed under it in
   * ascending order. A vertex is a member of its own row, at every position.
   */
  readonly rows: readonly Int32Array[]
}

/** The bucket key of one position of one word: the word with that letter masked out. */
function mask(word: string, position: number): string {
  return `${word.slice(0, position)}_${word.slice(position + 1)}`
}

/**
 * File every word under the `wordLength` keys that mask one of its positions.
 *
 * Two passes over the words and one temporary `Map` of keys: members are
 * appended in ascending vertex order, so every row comes out sorted and the
 * neighbor walk needs no later sort.
 *
 * Allocates two 32-bit ids per word per position, one in {@link rowOf} and one
 * in the bucket rows, plus one `Int32Array` object per bucket. The ids are the
 * payload the README compares against a stored edge list; the per-bucket
 * objects are overhead that comparison leaves out.
 *
 * Reads `dictionary` as already checked: every representation runs
 * `assertDictionary` first, because a repeated word or a word holding the `_`
 * mask would file two vertices under keys they do not share.
 */
export function wildcardBuckets(dictionary: WordDictionary): WildcardBuckets {
  const { words, wordLength } = dictionary
  const members: number[][] = []
  const bucketOf = new Map<string, number>()
  const rowOf = new Int32Array(words.length * wordLength)

  for (let vertex = 0; vertex < words.length; vertex += 1) {
    const word = words[vertex]

    for (let position = 0; position < wordLength; position += 1) {
      const key = mask(word, position)
      const known = bucketOf.get(key)

      if (known === undefined) {
        bucketOf.set(key, members.length)
        members.push([vertex])
        rowOf[vertex * wordLength + position] = members.length - 1
        continue
      }

      members[known].push(vertex)
      rowOf[vertex * wordLength + position] = known
    }
  }

  return { rowOf, rows: members.map((bucket) => Int32Array.from(bucket)) }
}

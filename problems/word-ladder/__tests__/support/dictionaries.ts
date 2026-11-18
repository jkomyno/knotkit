import { type WordDictionary, parseWords } from 'src'
import fc from 'fast-check'

/** Whether two words have the same length and differ at exactly one position. */
export function oneLetterApart(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false
  }

  let differences = 0

  for (let position = 0; position < left.length; position += 1) {
    if (left[position] !== right[position]) {
      differences += 1

      if (differences > 1) {
        return false
      }
    }
  }

  return differences === 1
}

/** Three-letter words over `a`, `b`, and `c`: 27 candidates, dense enough to hold several components. */
const THREE_LETTER_WORD = fc
  .tuple(fc.constantFrom('a', 'b', 'c'), fc.constantFrom('a', 'b', 'c'), fc.constantFrom('a', 'b', 'c'))
  .map((letters) => letters.join(''))

/**
 * Dictionaries small enough to brute-force in a property, with the shapes that
 * matter: isolated words, several components, and ladders of length two and
 * more.
 */
export const smallDictionaries: fc.Arbitrary<WordDictionary> = fc
  .uniqueArray(THREE_LETTER_WORD, { minLength: 1, maxLength: 12 })
  .map((words) => parseWords(words.join('\n')))

/** A word the dictionary holds, chosen by position so a property can pick a pair. */
export function wordAt(dictionary: WordDictionary, index: number): string {
  return dictionary.words[((index % dictionary.size) + dictionary.size) % dictionary.size]
}

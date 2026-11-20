import { type WordDictionary, parseWords } from 'src'
import fc from 'fast-check'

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

const THREE_LETTER_WORD = fc
  .tuple(fc.constantFrom('a', 'b', 'c'), fc.constantFrom('a', 'b', 'c'), fc.constantFrom('a', 'b', 'c'))
  .map((letters) => letters.join(''))

export const smallDictionaries: fc.Arbitrary<WordDictionary> = fc
  .uniqueArray(THREE_LETTER_WORD, { minLength: 1, maxLength: 12 })
  .map((words) => parseWords(words.join('\n')))

export function wordAt(dictionary: WordDictionary, index: number): string {
  return dictionary.words[((index % dictionary.size) + dictionary.size) % dictionary.size]
}

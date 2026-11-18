import { layoutRows } from '@knotkit/testing'
import { WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS, type WordDictionary, parseWords } from 'src'

/** A record assembled by hand, with lookups that agree with `words` unless a case overrides them. */
function handBuilt(words: readonly unknown[], overrides: Partial<WordDictionary> = {}): WordDictionary {
  const ids = new Map(words.map((word, vertex) => [word, vertex]))

  return {
    words: words as readonly string[],
    size: words.length,
    wordLength: 3,
    has: (word) => ids.has(word),
    indexOf: (word) => ids.get(word) ?? -1,
    ...overrides,
  }
}

describe('parseWords', () => {
  it('reads one word per line and skips a trailing newline', () => {
    const dictionary = parseWords('cat\ncot\ndog\n')

    expect(dictionary.words).toEqual(['cat', 'cot', 'dog'])
    expect(dictionary.size).toBe(3)
    expect(dictionary.wordLength).toBe(3)
  })

  it('skips blank lines inside the list', () => {
    expect(parseWords('\ncat\n\ncot\n\n').words).toEqual(['cat', 'cot'])
  })

  it('accepts CRLF line endings', () => {
    expect(parseWords('cat\r\ncot\r\n').words).toEqual(['cat', 'cot'])
  })

  it('answers has and indexOf in both directions', () => {
    const dictionary = parseWords('cat\ncot\ndog\n')

    expect(dictionary.has('cot')).toBe(true)
    expect(dictionary.indexOf('cot')).toBe(1)
    expect(dictionary.has('cow')).toBe(false)
    expect(dictionary.indexOf('cow')).toBe(-1)
    expect(dictionary.has('COT')).toBe(false)
  })

  it('freezes the record and the word list', () => {
    const dictionary = parseWords('cat\n')

    expect(Object.isFrozen(dictionary)).toBe(true)
    expect(Object.isFrozen(dictionary.words)).toBe(true)
  })

  it.each([
    { name: 'an empty list', text: '', detail: 'at least one word' },
    { name: 'blank lines only', text: '\n\n', detail: 'at least one word' },
    { name: 'a word of another length', text: 'cat\ncots', detail: '4-letter word' },
    { name: 'an uppercase word', text: 'cat\nCot', detail: 'not lowercase a to z' },
    { name: 'a digit', text: 'cat\nca1', detail: 'not lowercase a to z' },
    { name: 'a hyphen', text: 'cat\nc-t', detail: 'not lowercase a to z' },
    { name: 'a repeated word', text: 'cat\ncot\ncat', detail: 'repeats "cat"' },
    {
      name: 'a word of another length after a blank line',
      text: 'cat\n\ncots',
      detail: 'Line 3 holds a 4-letter word',
    },
    { name: 'a repeated word after blank lines', text: 'cat\n\n\ncat', detail: 'Line 4 repeats "cat"' },
  ])('rejects $name with a parse error', ({ text, detail }) => {
    expect(() => parseWords(text)).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-word-ladder',
        _tag: 'ParseError',
        code: 'PARSE_ERROR',
      }),
    )

    expect(() => parseWords(text)).toThrowError(detail)
  })
})

describe('WORD_GRAPH_LAYOUTS over a hand-built dictionary', () => {
  const cases = [
    { name: 'a repeated word', dictionary: handBuilt(['cat', 'cat']), detail: 'distinct words' },
    { name: 'a word holding the wildcard marker', dictionary: handBuilt(['c_t', 'cat']), detail: 'lowercase a to z' },
    { name: 'an uppercase word', dictionary: handBuilt(['cat', 'Cot']), detail: 'lowercase a to z' },
    { name: 'a word that is not a string', dictionary: handBuilt(['cat', 7]), detail: 'found 7 at vertex 1' },
    { name: 'a word of another length', dictionary: handBuilt(['cat', 'cots']), detail: 'to have 3 letters' },
    { name: 'no word at all', dictionary: handBuilt([]), detail: 'at least one word' },
    { name: 'a size that is not the word count', dictionary: handBuilt(['cat'], { size: 2 }), detail: 'declaring 2' },
    {
      name: 'an indexOf that numbers another word',
      dictionary: handBuilt(['cat', 'cot'], { indexOf: () => 0 }),
      detail: 'indexOf and has',
    },
    {
      name: 'a has that misses a stored word',
      dictionary: handBuilt(['cat', 'cot'], { has: () => false }),
      detail: 'indexOf and has',
    },
  ]

  describe.each(layoutRows(WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS))('%s', (_kind, factory) => {
    it.each(cases)('rejects $name as an invalid dictionary', ({ dictionary, detail }) => {
      expect(() => factory(dictionary)).toThrowError(
        expect.objectContaining({
          packageName: '@knotkit/problem-word-ladder',
          _tag: 'InvalidInputError',
          code: 'INVALID_DICTIONARY',
        }),
      )
      expect(() => factory(dictionary)).toThrowError(detail)
    })

    it('builds over a record that holds every invariant', () => {
      expect(factory(handBuilt(['cat', 'cot'])).adjacency.vertexCount).toBe(2)
    })
  })
})

import { parseWords } from 'src'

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

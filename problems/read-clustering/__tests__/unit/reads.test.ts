import { describe, expect, it } from 'bun:test'
import { parseFastq } from 'src'

const parseError = expect.objectContaining({
  moduleName: '@knotkit/problem-read-clustering',
  _tag: 'ParseError',
  code: 'PARSE_ERROR',
})

describe('parseFastq', () => {
  it('reads four-line records, keeping the name up to the first whitespace', () => {
    expect(parseFastq('@r1 sample=a\nACGT\n+\nIIII\n\n@r2\r\nGG\r\n+r2\r\n!#\r\n')).toEqual([
      { name: 'r1', sequence: 'ACGT', quality: 'IIII' },
      { name: 'r2', sequence: 'GG', quality: '!#' },
    ])
    expect(parseFastq('')).toEqual([])
  })

  it.each([
    ['a header without @', 'r1\nACGT\n+\nIIII\n', /Line 1 must start/],
    ['a header with no name before whitespace', '@ sample=a\nACGT\n+\nIIII\n', /Line 1 must start/],
    ['a truncated record', '@r1\nACGT\n+', /line 1 is not four lines/],
    ['a missing separator', '@r1\nACGT\n-\nIIII\n', /Line 3 must be the \+ separator/],
    ['a base outside ACGT', '@r1\nACNT\n+\nIIII\n', /uppercase A, C, G, and T/],
    ['a quality line of another length', '@r1\nACGT\n+\nIII\n', /3 quality characters for 4 bases/],
    ['a quality character below Phred+33', '@r1\nACGT\n+\nII I\n', /code 32 at offset 2/],
  ])('rejects %s, naming the line', (_name, text, message) => {
    expect(() => parseFastq(text)).toThrowError(parseError)
    expect(() => parseFastq(text)).toThrowError(message)
  })
})

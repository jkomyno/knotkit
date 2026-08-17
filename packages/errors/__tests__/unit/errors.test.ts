import { describe, expect, it } from 'vitest'
import { InvalidInputError, KnotkitError, ParseError } from 'src'

type Code = 'FOO' | 'BAR'

class TestInvalidInputError extends InvalidInputError<Code> {}
class TestParseError extends ParseError<Code> {}

describe('InvalidInputError', () => {
  it('carries the code, message, tag, and a matching name', () => {
    const error = new TestInvalidInputError('FOO', 'bad input')

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(KnotkitError)
    expect(error).toBeInstanceOf(InvalidInputError)
    expect(error._tag).toBe('InvalidInputError')
    expect(error.code).toBe('FOO')
    expect(error.message).toBe('bad input')
    expect(error.name).toBe('TestInvalidInputError')
  })
})

describe('ParseError', () => {
  it('carries the code, message, tag, and a matching name', () => {
    const error = new TestParseError('BAR', 'bad payload')

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(KnotkitError)
    expect(error).toBeInstanceOf(ParseError)
    expect(error._tag).toBe('ParseError')
    expect(error.code).toBe('BAR')
    expect(error.message).toBe('bad payload')
    expect(error.name).toBe('TestParseError')
  })

  it('is not an InvalidInputError, so callers can discriminate by category', () => {
    const error = new TestParseError('BAR', 'bad payload')

    expect(error).not.toBeInstanceOf(InvalidInputError)
  })
})

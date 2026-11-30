import { describe, expect, expectTypeOf, it } from 'bun:test'
import {
  InvalidInputError,
  KnotkitError,
  ParseError,
  assertElements,
  isInvalidInputError,
  isKnotkitError,
  isParseError,
  safeString,
} from '../../src'

type Code = 'FOO' | 'BAR'

class TestInvalidInputError extends InvalidInputError<Code> {
  readonly moduleName = 'knotkit/test' as const
}

class TestParseError extends ParseError<Code> {
  readonly moduleName = 'knotkit/test' as const
}

describe('InvalidInputError', () => {
  it('carries the package, code, message, tag, and a matching name', () => {
    const error = new TestInvalidInputError('FOO', 'bad input')

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(KnotkitError)
    expect(error).toBeInstanceOf(InvalidInputError)
    expect(error._tag).toBe('InvalidInputError')
    expect(error.moduleName).toBe('knotkit/test')
    expect(error.code).toBe('FOO')
    expect(error.message).toBe('bad input')
    expect(error.name).toBe('TestInvalidInputError')
  })
})

describe('ParseError', () => {
  it('carries the package, code, message, tag, and a matching name', () => {
    const error = new TestParseError('BAR', 'bad payload')

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(KnotkitError)
    expect(error).toBeInstanceOf(ParseError)
    expect(error._tag).toBe('ParseError')
    expect(error.moduleName).toBe('knotkit/test')
    expect(error.code).toBe('BAR')
    expect(error.message).toBe('bad payload')
    expect(error.name).toBe('TestParseError')
  })

  it('is not an InvalidInputError, so callers can discriminate by category', () => {
    const error = new TestParseError('BAR', 'bad payload')

    expect(error).not.toBeInstanceOf(InvalidInputError)
  })
})

describe('structural guards', () => {
  const parse = new TestParseError('BAR', 'bad payload')
  const input = new TestInvalidInputError('FOO', 'bad input')
  const foreign = {
    moduleName: 'knotkit/other',
    _tag: 'ParseError',
    code: 'BAR',
    message: 'from another realm',
  }

  it('recognise instances by shape, not by class identity', () => {
    expect(isKnotkitError(parse)).toBe(true)
    expect(isKnotkitError(input)).toBe(true)
    expect(isKnotkitError(foreign)).toBe(true)
    expect(isKnotkitError({ ...foreign, moduleName: '@knotkit/problem-other' })).toBe(true)
    expect(isParseError(foreign)).toBe(true)
    expect(foreign).not.toBeInstanceOf(KnotkitError)
  })

  it('discriminate the two categories', () => {
    expect(isParseError(parse)).toBe(true)
    expect(isParseError(input)).toBe(false)
    expect(isInvalidInputError(input)).toBe(true)
    expect(isInvalidInputError(parse)).toBe(false)
  })

  it('reject values that lack the Knotkit shape', () => {
    expect(isKnotkitError(null)).toBe(false)
    expect(isKnotkitError(new Error('plain'))).toBe(false)
    expect(isKnotkitError({ ...foreign, moduleName: 'other' })).toBe(false)
    expect(isKnotkitError({ ...foreign, moduleName: '@knotkit/other' })).toBe(false)
    expect(isKnotkitError({ ...foreign, code: 1 })).toBe(false)
  })

  it('narrow to the category shape', () => {
    const value: unknown = parse

    if (isParseError(value)) {
      expectTypeOf(value._tag).toEqualTypeOf<'ParseError'>()
      expectTypeOf(value.code).toEqualTypeOf<string>()
    }
  })
})

describe('assertElements', () => {
  it('narrows values when every guard succeeds', () => {
    const values: readonly unknown[] = ['a', 'b']

    assertElements(
      values,
      (value): value is string => typeof value === 'string',
      (invalidIndex) => new TestParseError('BAR', `invalid element at ${invalidIndex}`),
    )

    expectTypeOf(values).toEqualTypeOf<readonly string[]>()
    expect(values).toEqual(['a', 'b'])
  })

  it('throws the caller-provided error for the first rejected element', () => {
    expect(() =>
      assertElements(
        ['a', 1, false],
        (value): value is string => typeof value === 'string',
        (invalidIndex) => new TestParseError('BAR', `invalid element at ${invalidIndex}`),
      ),
    ).toThrow(new TestParseError('BAR', 'invalid element at 1'))
  })
})

describe('safeString', () => {
  it('formats ordinary values with their standard string coercion', () => {
    expect(safeString(42)).toBe('42')
    expect(safeString(Symbol('kind'))).toBe('Symbol(kind)')
  })

  it("does not let hostile coercion replace the caller's error", () => {
    const hostile = {
      [Symbol.toPrimitive](): never {
        throw new Error('escaped coercion')
      },
    }

    expect(safeString(hostile)).toBe('[unstringifiable]')
  })
})

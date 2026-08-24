import { describe, expect, it } from 'vitest'
import { InvalidInputError, KnotkitError, ParseError, assertElements, safeString } from 'src'

type Code = 'FOO' | 'BAR'

class TestInvalidInputError extends InvalidInputError<Code> {
  readonly packageName = '@knotkit/test' as const
}

class TestParseError extends ParseError<Code> {
  readonly packageName = '@knotkit/test' as const
}

describe('InvalidInputError', () => {
  it('carries the package, code, message, tag, and a matching name', () => {
    const error = new TestInvalidInputError('FOO', 'bad input')

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(KnotkitError)
    expect(error).toBeInstanceOf(InvalidInputError)
    expect(error._tag).toBe('InvalidInputError')
    expect(error.packageName).toBe('@knotkit/test')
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
    expect(error.packageName).toBe('@knotkit/test')
    expect(error.code).toBe('BAR')
    expect(error.message).toBe('bad payload')
    expect(error.name).toBe('TestParseError')
  })

  it('is not an InvalidInputError, so callers can discriminate by category', () => {
    const error = new TestParseError('BAR', 'bad payload')

    expect(error).not.toBeInstanceOf(InvalidInputError)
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

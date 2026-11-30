import { KnotkitError } from 'knotkit/errors'
import { describe, expect, expectTypeOf, it } from 'bun:test'

import { mapWireSerializationError, WireInvalidInputError, type WireSerializationCodeMap } from '../../src'

type BenchCode = 'RANGE' | 'ENCODING' | 'CODEC' | 'NOT_INJECTIVE'

class BenchInvalidInputError extends KnotkitError {
  readonly moduleName = 'knotkit/wire' as const
  readonly _tag = 'InvalidInputError' as const
  readonly code: BenchCode

  constructor(code: BenchCode, message: string) {
    super(message)
    this.code = code
  }
}

const codes: WireSerializationCodeMap<BenchCode> = {
  INVALID_ARGUMENT: 'RANGE',
  INVALID_STRING: 'ENCODING',
  INVALID_CODEC_RESULT: 'CODEC',
  NON_INJECTIVE_CODEC: 'NOT_INJECTIVE',
}

const makeError = (code: BenchCode, detail: string): BenchInvalidInputError => new BenchInvalidInputError(code, detail)

const fail = (code: ConstructorParameters<typeof WireInvalidInputError>[0], detail: string) => () => {
  throw new WireInvalidInputError(code, detail)
}

describe('mapWireSerializationError', () => {
  it('returns the write result untouched when nothing throws', () => {
    expect(mapWireSerializationError(codes, makeError, 'artifact', () => 7)).toBe(7)
  })

  it('translates each wire caller-contract code to the package code', () => {
    const cases = [
      ['INVALID_ARGUMENT', 'RANGE'],
      ['INVALID_STRING', 'ENCODING'],
      ['INVALID_CODEC_RESULT', 'CODEC'],
      ['NON_INJECTIVE_CODEC', 'NOT_INJECTIVE'],
    ] as const

    for (const [wireCode, expected] of cases) {
      expect(() => mapWireSerializationError(codes, makeError, 'artifact', fail(wireCode, 'rejected'))).toThrowError(
        expect.objectContaining({ moduleName: 'knotkit/wire', code: expected }),
      )
    }
  })

  it('names the operation in the translated message', () => {
    expect(() =>
      mapWireSerializationError(
        codes,
        makeError,
        'heap artifact',
        fail('NON_INJECTIVE_CODEC', 'two values share bytes'),
      ),
    ).toThrowError(/^Binary heap artifact: two values share bytes$/)
  })

  it('rethrows an error that is not a wire caller-contract failure', () => {
    const foreign = new RangeError('not a wire error')

    expect(() =>
      mapWireSerializationError(codes, makeError, 'artifact', () => {
        throw foreign
      }),
    ).toThrowError(foreign)
  })

  it('requires a translation for every wire code', () => {
    // @ts-expect-error - a partial map would leave a wire failure untranslated.
    const incomplete: WireSerializationCodeMap<'RANGE'> = { INVALID_ARGUMENT: 'RANGE' }

    expect(Object.keys(incomplete)).toEqual(['INVALID_ARGUMENT'])
  })

  it('pins the wire code union the map must cover', () => {
    expectTypeOf<keyof WireSerializationCodeMap<string>>().toEqualTypeOf<
      'INVALID_ARGUMENT' | 'INVALID_STRING' | 'INVALID_CODEC_RESULT' | 'NON_INJECTIVE_CODEC'
    >()
  })
})

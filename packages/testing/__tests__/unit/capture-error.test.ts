import { describe, expect, it } from 'bun:test'

import { captureError, TestingInvalidInputError } from '../../src'

describe('captureError', () => {
  it('returns the error the probe threw, without wrapping it', () => {
    const thrown = new RangeError('too small')

    expect(
      captureError(() => {
        throw thrown
      }),
    ).toBe(thrown)
  })

  it('returns a thrown non-error value as it was thrown', () => {
    expect(
      captureError(() => {
        throw 'plain string'
      }),
    ).toBe('plain string')
  })

  it('raises a harness error when the probe returns instead of throwing', () => {
    expect(() => captureError(() => 1)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/testing', _tag: 'InvalidInputError', code: 'NOT_THROWN' }),
    )
    expect(() => captureError(() => 1)).toThrowError(TestingInvalidInputError)
  })
})

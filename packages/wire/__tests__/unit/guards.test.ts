import { describe, expect, it } from 'vitest'

import { assertDecodeBudget, assertStableBuffer } from 'src'

import { failureFactories } from '../test-support'

describe('assertStableBuffer', () => {
  it('rejects a SharedArrayBuffer before decoding', () => {
    const shared = new SharedArrayBuffer(8)
    expect(() => assertStableBuffer(new Uint8Array(shared), failureFactories)).toThrow(/fixed-length/i)
  })

  it('rejects work beyond the caller budget', () => {
    expect(() => assertDecodeBudget(11, 10, failureFactories)).toThrow(/budget/i)
    expect(() => assertDecodeBudget(10, 10, failureFactories)).not.toThrow()
  })
})

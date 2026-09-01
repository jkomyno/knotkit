import { describe, expect, it } from 'vitest'

import { decodeStringTable, encodeStringTable } from 'src'

import { failureFactories } from '../test-support'

describe('encodeStringTable', () => {
  it('round-trips empty, repeated, and astral strings', () => {
    const strings = ['', 'alpha', 'alpha', '🪢']
    expect(decodeStringTable(encodeStringTable(strings), failureFactories)).toEqual(strings)
  })

  it('rejects unpaired surrogates', () => {
    expect(() => encodeStringTable(['\ud800'])).toThrow(/surrogate/i)
  })

  it('rejects non-monotone offsets and malformed UTF-8', () => {
    const offsets = encodeStringTable(['a', 'b'])
    new DataView(offsets.buffer).setUint32(12, 3, true)
    expect(() => decodeStringTable(offsets, failureFactories)).toThrow(/offset/i)

    const malformed = encodeStringTable(['a'])
    malformed[malformed.length - 1] = 0xff
    expect(() => decodeStringTable(malformed, failureFactories)).toThrow(/UTF-8/i)
  })
})

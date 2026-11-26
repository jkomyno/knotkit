import { describe, expect, it } from 'vitest'

import { decodeStringTable, encodeStringTable, type WireInvalidInputError } from '../../src'

import { failureFactories } from '../test-support'

describe('encodeStringTable', () => {
  it('round-trips empty, repeated, and astral strings', () => {
    const strings = ['', 'alpha', 'alpha', '🪢']
    const encoded = encodeStringTable(strings)

    expect(encoded[0]).toBe(0)
    expect(decodeStringTable(encoded, failureFactories)).toEqual(strings)
    expect(encodeStringTable(['', 'alpha'])[0]).toBe(1)
  })

  it('rejects unpaired surrogates with INVALID_STRING and the offending index', () => {
    expect(() => encodeStringTable(['a', '\ud800'])).toThrow(/index 1 contains an unpaired surrogate/i)
    expect(() => encodeStringTable(['\ud800'])).toThrow(
      expect.objectContaining<Partial<WireInvalidInputError>>({ code: 'INVALID_STRING' }),
    )
  })

  it('rejects non-monotone offsets and malformed UTF-8', () => {
    const offsets = encodeStringTable(['a', 'b'])

    new DataView(offsets.buffer).setUint32(12, 3, true)
    expect(() => decodeStringTable(offsets, failureFactories)).toThrow(/offset/i)

    const malformed = encodeStringTable(['a'])

    malformed[malformed.length - 1] = 0xff
    expect(() => decodeStringTable(malformed, failureFactories)).toThrow(/UTF-8/i)
  })

  it('rejects an ASCII flag over non-ASCII UTF-8', () => {
    const table = encodeStringTable(['é'])

    table[0] = 1

    expect(() => decodeStringTable(table, failureFactories)).toThrow(/ASCII flag/i)
  })

  it('rejects a count that disagrees with the package header before allocating offsets', () => {
    const table = encodeStringTable(['a'])

    new DataView(table.buffer).setUint32(4, 0xffff_ffff, true)

    expect(() => decodeStringTable(table, failureFactories, 1)).toThrow(/package header/i)
  })
})

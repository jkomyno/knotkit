import { describe, expect, it } from 'vitest'

import { crc32, deserializeEnvelope, serializeEnvelope, WireInvalidInputError } from '../../src'

import { failureFactories } from '../test-support'

describe('serializeEnvelope', () => {
  it('round-trips a package header and aligned sections', () => {
    const bytes = serializeEnvelope({
      magic: Uint8Array.of(0x4b, 0x4b, 0x44, 0x53),
      payloadVersion: 1,
      packageHeader: Uint8Array.of(3, 5),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
        { tag: 7, bytes: Uint8Array.of(4, 5) },
      ],
    })

    expect(deserializeEnvelope(bytes, Uint8Array.of(0x4b, 0x4b, 0x44, 0x53), failureFactories)).toEqual({
      payloadVersion: 1,
      packageHeader: Uint8Array.of(3, 5),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
        { tag: 7, bytes: Uint8Array.of(4, 5) },
      ],
    })
  })

  it('rejects a changed payload when integrity is enabled', () => {
    const magic = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
    const bytes = serializeEnvelope({
      magic,
      payloadVersion: 1,
      packageHeader: new Uint8Array(),
      sections: [{ tag: 1, bytes: Uint8Array.of(1, 2, 3) }],
      integrity: true,
    })
    bytes[40] ^= 1

    expect(() => deserializeEnvelope(bytes, magic, failureFactories)).toThrow(/integrity/i)
  })

  it('rejects overlapping section geometry before returning bytes', () => {
    const magic = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
    const bytes = serializeEnvelope({
      magic,
      payloadVersion: 1,
      packageHeader: new Uint8Array(),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1) },
        { tag: 2, bytes: Uint8Array.of(2) },
      ],
    })
    new DataView(bytes.buffer).setUint32(32, 40, true)

    expect(() => deserializeEnvelope(bytes, magic, failureFactories)).toThrow(/partition/i)
  })

  it('validates unknown sections without retaining their bytes', () => {
    const magic = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
    const bytes = serializeEnvelope({
      magic,
      payloadVersion: 1,
      packageHeader: new Uint8Array(),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1) },
        { tag: 99, bytes: Uint8Array.of(2) },
      ],
    })

    expect(deserializeEnvelope(bytes, magic, failureFactories, { retainSection: (tag) => tag === 1 }).sections).toEqual(
      [{ tag: 1, bytes: Uint8Array.of(1) }],
    )
  })

  it.each([
    ['envelope version', (bytes: Uint8Array) => (bytes[4] = 2)],
    ['payload length', (bytes: Uint8Array) => new DataView(bytes.buffer).setUint32(12, 0, true)],
    ['directory reserved bytes', (bytes: Uint8Array) => (bytes[18] = 1)],
    ['section alignment', (bytes: Uint8Array) => new DataView(bytes.buffer).setUint32(21, 31, true)],
    ['directory padding', (bytes: Uint8Array) => (bytes[29] = 1)],
    ['section padding', (bytes: Uint8Array) => (bytes[33] = 1)],
  ])('rejects invalid %s', (_name, mutate) => {
    const magic = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
    const bytes = serializeEnvelope({
      magic,
      payloadVersion: 1,
      packageHeader: Uint8Array.of(1),
      sections: [{ tag: 1, bytes: Uint8Array.of(2) }],
    })
    mutate(bytes)

    expect(() => deserializeEnvelope(bytes, magic, failureFactories)).toThrow(WireInvalidInputError)
  })

  it('rejects aligned lengths outside the uint32 payload range before allocation', () => {
    const oversized = { byteLength: 0xffff_ffff } as Uint8Array

    expect(() =>
      serializeEnvelope({
        magic: Uint8Array.of(0x4b, 0x4b, 0x44, 0x53),
        payloadVersion: 1,
        packageHeader: new Uint8Array(),
        sections: [{ tag: 1, bytes: oversized }],
      }),
    ).toThrow(/32-bit payload limit/i)
  })
})

describe('crc32', () => {
  it('computes the reflected CRC-32 check value for the standard nine-byte vector', () => {
    expect(crc32(Uint8Array.from('123456789', (character) => character.charCodeAt(0)))).toBe(0xcbf4_3926)
  })

  it('computes zero for empty input', () => {
    expect(crc32(new Uint8Array(0))).toBe(0)
  })
})

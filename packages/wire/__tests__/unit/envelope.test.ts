import { describe, expect, it } from 'vitest'

import { decodeEnvelope, encodeEnvelope } from 'src'

import { failureFactories } from '../test-support'

describe('encodeEnvelope', () => {
  it('round-trips a package header and aligned sections', () => {
    const bytes = encodeEnvelope({
      magic: Uint8Array.of(0x4b, 0x4b, 0x44, 0x53),
      payloadVersion: 1,
      packageHeader: Uint8Array.of(3, 5),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
        { tag: 7, bytes: Uint8Array.of(4, 5) },
      ],
    })

    expect(decodeEnvelope(bytes, Uint8Array.of(0x4b, 0x4b, 0x44, 0x53), failureFactories)).toEqual({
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
    const bytes = encodeEnvelope({
      magic,
      payloadVersion: 1,
      packageHeader: new Uint8Array(),
      sections: [{ tag: 1, bytes: Uint8Array.of(1, 2, 3) }],
      integrity: true,
    })
    bytes[40] ^= 1

    expect(() => decodeEnvelope(bytes, magic, failureFactories)).toThrow(/integrity/i)
  })

  it('rejects overlapping section geometry before returning bytes', () => {
    const magic = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
    const bytes = encodeEnvelope({
      magic,
      payloadVersion: 1,
      packageHeader: new Uint8Array(),
      sections: [
        { tag: 1, bytes: Uint8Array.of(1) },
        { tag: 2, bytes: Uint8Array.of(2) },
      ],
    })
    new DataView(bytes.buffer).setUint32(32, 40, true)

    expect(() => decodeEnvelope(bytes, magic, failureFactories)).toThrow(/partition/i)
  })
})

import { afterEach, describe, expect, it } from 'bun:test'
import { replaceGlobal } from 'knotkit/testing'

import { ViewBytes } from '../../../__tests__/view-bytes'
import {
  crc32,
  deserializeEnvelope,
  inspectEnvelope,
  serializeEnvelope,
  tamperEnvelope,
  WIRE_FAILURE_CODES,
  WIRE_FAILURE_REASONS,
  WIRE_TAMPER_REASONS,
  wireFailureFactories,
  WireInvalidInputError,
} from '../../src'

import { failureFactories } from '../test-support'

const codedFactories = wireFailureFactories(
  (code, detail) => new WireInvalidInputError('INVALID_ARGUMENT', `${code}: ${detail}`),
)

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

describe('inspectEnvelope', () => {
  const magic = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
  const input = {
    magic,
    payloadVersion: 1,
    packageHeader: Uint8Array.of(3, 5),
    sections: [
      { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
      { tag: 7, bytes: Uint8Array.of(4, 5) },
    ],
  }

  it.each([false, true])('returns every part, so framing them reproduces the bytes (integrity = %s)', (integrity) => {
    const bytes = serializeEnvelope({ ...input, integrity })
    const parts = inspectEnvelope(bytes)

    expect(parts).toEqual({ ...input, integrity })
    expect(serializeEnvelope(parts)).toEqual(bytes)
  })

  it('returns independent parts when the input slice returns a view', () => {
    const before = serializeEnvelope(input)
    const bytes = ViewBytes.from(before)
    const parts = inspectEnvelope(bytes)

    parts.magic[0] = 0
    parts.packageHeader[0] = 9
    parts.sections[0].bytes[0] = 9

    expect([...bytes]).toEqual([...before])
  })

  it('refuses bytes that are not a valid envelope, naming the reason', () => {
    expect(() => inspectEnvelope(Uint8Array.of(1, 2, 3))).toThrow(
      expect.objectContaining({
        moduleName: 'knotkit/wire',
        code: 'INVALID_ARGUMENT',
        message: expect.stringContaining('TRUNCATED_PAYLOAD'),
      }),
    )
  })
})

describe('tamperEnvelope', () => {
  const magic = Uint8Array.of(0x4b, 0x4b, 0x44, 0x53)
  const input = {
    magic,
    payloadVersion: 1,
    packageHeader: Uint8Array.of(3, 5),
    sections: [
      { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
      { tag: 7, bytes: Uint8Array.of(4, 5) },
    ],
  }

  let restore: (() => void) | undefined

  afterEach(() => {
    restore?.()
  })

  it('refuses unstable-buffer where the runtime exposes no SharedArrayBuffer', () => {
    restore = replaceGlobal('SharedArrayBuffer', undefined)

    expect(() => tamperEnvelope(serializeEnvelope(input), 'unstable-buffer')).toThrow(
      expect.objectContaining({ moduleName: 'knotkit/wire', code: 'INVALID_ARGUMENT' }),
    )
  })

  it('names only wire failure reasons', () => {
    expect(WIRE_FAILURE_REASONS).toEqual(expect.arrayContaining([...WIRE_TAMPER_REASONS]))
    expect(Object.isFrozen(WIRE_TAMPER_REASONS)).toBe(true)
  })

  describe.each([false, true])('integrity = %s', (integrity) => {
    const bytes = serializeEnvelope({ ...input, integrity })

    it.each(WIRE_TAMPER_REASONS.filter((reason) => reason !== 'unsupported-payload-version'))(
      'damages a copy so the envelope fails for exactly %s',
      (reason) => {
        const tampered = tamperEnvelope(bytes, reason)

        expect(() => deserializeEnvelope(tampered, magic, codedFactories)).toThrow(
          expect.objectContaining({ message: expect.stringMatching(new RegExp(`^${WIRE_FAILURE_CODES[reason]}: `)) }),
        )
        expect(deserializeEnvelope(bytes, magic, codedFactories).payloadVersion).toBe(1)
      },
    )

    it('keeps the envelope valid for unsupported-payload-version and changes only that byte', () => {
      const tampered = tamperEnvelope(bytes, 'unsupported-payload-version')

      expect(inspectEnvelope(tampered)).toEqual({ ...input, integrity, payloadVersion: 254 })
    })
  })

  it.each(['invalid-section-geometry', 'misaligned-section'] as const)(
    'refuses %s for an envelope with no section to damage',
    (reason) => {
      const empty = serializeEnvelope({ ...input, sections: [] })

      expect(() => tamperEnvelope(empty, reason)).toThrow(
        expect.objectContaining({ code: 'INVALID_ARGUMENT', message: expect.stringContaining(reason) }),
      )
    },
  )
})

describe('crc32', () => {
  it('computes the reflected CRC-32 check value for the standard nine-byte vector', () => {
    expect(crc32(Uint8Array.from('123456789', (character) => character.charCodeAt(0)))).toBe(0xcbf4_3926)
  })

  it('computes zero for empty input', () => {
    expect(crc32(new Uint8Array(0))).toBe(0)
  })
})

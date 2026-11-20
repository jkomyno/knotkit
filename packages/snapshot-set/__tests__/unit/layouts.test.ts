import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { serializeEnvelope, stringCodec } from 'knotkit/wire'
import {
  SNAPSHOT_SET_KINDS,
  __SNAPSHOT_SET_LAYOUTS,
  SNAPSHOT_SET_PARSE_ERROR_CODES,
  SnapshotSetParseError,
  snapshotSet,
} from '../../src'
import { deserializeSnapshotSet, serializeSnapshotSet, serializeSnapshotSetJson } from '../../src/wire'

const SHARED_BINARY_PARSE_CODES = [
  'INVALID_MAGIC',
  'UNSUPPORTED_ENVELOPE_VERSION',
  'UNSUPPORTED_PAYLOAD_VERSION',
  'INVALID_SECTION_GEOMETRY',
  'NONZERO_PADDING',
  'MISALIGNED_SECTION',
  'TRUNCATED_PAYLOAD',
  'INVALID_CODEC_RESULT',
  'DECODE_BUDGET_EXCEEDED',
  'UNSTABLE_BUFFER',
  'WRONG_FORMAT',
  'INTEGRITY_MISMATCH',
] as const

describe('SNAPSHOT_SET_KINDS', () => {
  it('covers every kind a factory in this package reports', () => {
    expect([...SNAPSHOT_SET_KINDS]).toEqual([snapshotSet<string>().kind])
  })
})

describe('__SNAPSHOT_SET_LAYOUTS', () => {
  it('is frozen and covers every declared kind', () => {
    expect(Object.isFrozen(__SNAPSHOT_SET_LAYOUTS)).toBe(true)
    expect(Object.keys(__SNAPSHOT_SET_LAYOUTS)).toEqual(SNAPSHOT_SET_KINDS)
    expect(__SNAPSHOT_SET_LAYOUTS['version-chain'](['a']).kind).toBe('version-chain')
  })
})

describe('binary layout enrollment', () => {
  it.each(Object.entries(__SNAPSHOT_SET_LAYOUTS))(
    'round-trips and matches the %s golden artifact',
    async (kind, create) => {
      const source = create(['alpha', 'beta', 'gamma'])
      source.createSnapshot()
      source.delete('beta')
      source.createSnapshot()
      const bytes = serializeSnapshotSet(source, stringCodec)
      const restored = deserializeSnapshotSet(bytes, { codec: stringCodec })
      const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))

      expect(restored.kind).toBe(kind)
      expect(serializeSnapshotSetJson(restored)).toEqual(serializeSnapshotSetJson(source))
      expect(bytes).toEqual(fixture)
    },
  )

  it('keeps every shared binary parse-code spelling', () => {
    expect(SNAPSHOT_SET_PARSE_ERROR_CODES).toEqual(expect.arrayContaining([...SHARED_BINARY_PARSE_CODES]))
  })

  it('maps truncated and foreign envelopes to SnapshotSetParseError', () => {
    const bytes = serializeSnapshotSet(snapshotSet(['a']), stringCodec)
    const deserializeTruncated = () => deserializeSnapshotSet(bytes.slice(0, -1), { codec: stringCodec })
    expect(deserializeTruncated).toThrow(SnapshotSetParseError)
    expect(deserializeTruncated).toThrow(
      expect.objectContaining<Partial<SnapshotSetParseError>>({
        moduleName: 'knotkit/snapshot-set',
        code: 'TRUNCATED_PAYLOAD',
      }),
    )

    for (const magic of ['KKDS', 'KKHP', 'KKTR']) {
      const foreign = serializeEnvelope({
        magic: new TextEncoder().encode(magic),
        payloadVersion: 1,
        packageHeader: new Uint8Array(),
        sections: [],
      })
      const deserializeForeign = () => deserializeSnapshotSet(foreign, { codec: stringCodec })
      expect(deserializeForeign).toThrow(SnapshotSetParseError)
      expect(deserializeForeign).toThrow(
        expect.objectContaining<Partial<SnapshotSetParseError>>({ code: 'INVALID_MAGIC' }),
      )
    }
  })
})

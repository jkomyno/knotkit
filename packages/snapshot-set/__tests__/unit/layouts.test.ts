import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'bun:test'
import { WIRE_FAILURE_CODES, serializeEnvelope, stringCodec } from 'knotkit/wire'
import { SNAPSHOT_SET_KINDS, __SNAPSHOT_SET_LAYOUTS, SNAPSHOT_SET_PARSE_ERROR_CODES, snapshotSet } from '../../src'
import { deserializeSnapshotSet, serializeSnapshotSet, serializeSnapshotSetJson } from '../../src/wire'
import { withCurrentProducerVersion } from './helpers/golden'

describe('SNAPSHOT_SET_KINDS', () => {
  it('covers every kind a factory in this package reports', () => {
    expect([...SNAPSHOT_SET_KINDS]).toEqual([snapshotSet<string>().kind])
  })
})

describe('__SNAPSHOT_SET_LAYOUTS', () => {
  it('is frozen and covers every declared kind', () => {
    expect(Object.isFrozen(__SNAPSHOT_SET_LAYOUTS)).toBe(true)
    expect(Object.keys(__SNAPSHOT_SET_LAYOUTS)).toEqual<unknown>(SNAPSHOT_SET_KINDS)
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

      expect(restored.kind).toBe<unknown>(kind)
      expect(serializeSnapshotSetJson(restored)).toEqual(serializeSnapshotSetJson(source))
      expect(bytes).toEqual(withCurrentProducerVersion(fixture))
    },
  )

  it('keeps every shared binary parse-code spelling', () => {
    expect(SNAPSHOT_SET_PARSE_ERROR_CODES).toEqual(expect.arrayContaining(Object.values(WIRE_FAILURE_CODES)))
  })

  it.each(['KKHP', 'KKDS', 'KKTR', 'KKSC', 'KKBS', 'KKGR'])(
    'refuses an artifact carrying the sibling magic %s',
    (magic) => {
      const foreign = serializeEnvelope({
        magic: new TextEncoder().encode(magic),
        payloadVersion: 1,
        packageHeader: new Uint8Array(),
        sections: [],
      })

      expect(() => deserializeSnapshotSet(foreign, { codec: stringCodec })).toThrow(
        expect.objectContaining({ moduleName: 'knotkit/snapshot-set', code: 'INVALID_MAGIC' }),
      )
    },
  )
})

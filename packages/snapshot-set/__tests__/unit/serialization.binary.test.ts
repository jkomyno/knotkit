import { readFile } from 'node:fs/promises'
import { captureError, editArtifact, wireConformanceRows } from 'knotkit/testing'
import { inspectEnvelope, stringCodec, uint32Codec } from 'knotkit/wire'
import {
  SNAPSHOT_SET_INVALID_INPUT_ERROR_CODES,
  SNAPSHOT_SET_PARSE_ERROR_CODES,
  SnapshotSetInvalidInputError,
  snapshotSet,
} from '../../src'
import {
  deserializeSnapshotSet,
  deserializeSnapshotSetJson,
  serializeSnapshotSet,
  serializeSnapshotSetJson,
} from '../../src/wire'
import { withCurrentProducerVersion } from './helpers/golden'

describe('binary round trip', () => {
  it('preserves current and historical membership for every minted snapshot', () => {
    const set = snapshotSet<string>()

    set.add('a')
    set.add('b')
    const first = set.createSnapshot()

    set.delete('a')
    const second = set.createSnapshot()
    const restored = deserializeSnapshotSet(serializeSnapshotSet(set, stringCodec), { codec: stringCodec })

    expect([...restored.values()]).toEqual([...set.values()])
    expect([...restored.valuesAt(first)]).toEqual([...set.valuesAt(first)])
    expect([...restored.valuesAt(second)]).toEqual([...set.valuesAt(second)])
    expect(serializeSnapshotSetJson(restored)).toEqual(serializeSnapshotSetJson(set))
  })

  it('round-trips a set without snapshots', () => {
    const set = snapshotSet(['a', 'b'])

    set.delete('a')

    const restored = deserializeSnapshotSet(serializeSnapshotSet(set, stringCodec), { codec: stringCodec })

    expect(serializeSnapshotSetJson(restored)).toEqual(serializeSnapshotSetJson(set))
  })

  it('round-trips long histories and recomputes current size from parity', () => {
    const set = snapshotSet(['a', 'b', 'c'])

    for (let round = 0; round < 20; round += 1) {
      for (const value of ['a', 'b', 'c']) {
        if (!set.delete(value)) {
          set.add(value)
        }
      }

      set.createSnapshot()
    }

    const restored = deserializeSnapshotSet(serializeSnapshotSet(set, stringCodec), { codec: stringCodec })

    expect(serializeSnapshotSetJson(restored)).toEqual(serializeSnapshotSetJson(set))
    expect(restored.size).toBe(set.size)
  })

  it('preserves versions and snapshot ids above uint32', () => {
    const version = 0x1_0000_0000
    const set = deserializeSnapshotSetJson({
      schemaVersion: 1,
      kind: 'version-chain',
      values: ['a'],
      history: [[1]],
      snapshots: [version],
      version,
    })
    const bytes = serializeSnapshotSet(set, stringCodec)
    const restored = deserializeSnapshotSet(bytes, { codec: stringCodec })

    expect(serializeSnapshotSetJson(restored)).toEqual(serializeSnapshotSetJson(set))
    expect(restored.createSnapshot()).toBe(version + 1)
  })

  it('selects the uint64 history width for a version above 2 ** 32', () => {
    const version = 2 ** 40 + 7
    const set = deserializeSnapshotSetJson({
      schemaVersion: 1,
      kind: 'version-chain',
      values: ['a', 'b'],
      history: [[1, 2], [version - 1]],
      snapshots: [version],
      version,
    })
    const bytes = serializeSnapshotSet(set, stringCodec)
    const restored = deserializeSnapshotSet(bytes, { codec: stringCodec })
    const { packageHeader } = inspectEnvelope(bytes)

    expect({ historyWidth: packageHeader[1], lengthWidth: packageHeader[2] }).toEqual({
      historyWidth: 8,
      lengthWidth: 1,
    })
    expect(serializeSnapshotSetJson(restored)).toEqual(serializeSnapshotSetJson(set))
    expect(restored.createSnapshot()).toBe(version + 1)
  })

  it('serializes a single value with more than 1,000,000 toggles without overflowing the call stack', () => {
    const set = snapshotSet<string>()

    for (let round = 0; round < 600_000; round += 1) {
      set.add('a')
      set.delete('a')
    }

    set.add('a')
    const id = set.createSnapshot()
    const restored = deserializeSnapshotSet(serializeSnapshotSet(set, stringCodec), { codec: stringCodec })

    expect(restored.size).toBe(1)
    expect([...restored.values()]).toEqual(['a'])
    expect(restored.hasAt(id, 'a')).toBe(true)
  }, 30_000)

  it('rejects cross-value history order violations after decoding delta runs', () => {
    const bytes = editArtifact(serializeSnapshotSet(snapshotSet(['a', 'b']), stringCodec), {
      sections: { 3: (deltas) => deltas.fill(2, 0, 1).fill(1, 1, 2) },
    })

    expect(() => deserializeSnapshotSet(bytes, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'HISTORY_ORDER_VIOLATION' }),
    )
  })

  it('rejects a toggle version above the carried version while expanding delta runs', () => {
    const bytes = editArtifact(serializeSnapshotSet(snapshotSet(['a', 'b']), stringCodec), {
      sections: { 3: (deltas) => deltas.fill(200, 1, 2) },
    })

    expect(() => deserializeSnapshotSet(bytes, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'HISTORY_EXCEEDS_VERSION' }),
    )
  })

  it('rejects a repeated toggle version while expanding delta runs', () => {
    const set = snapshotSet<string>(['a'])

    set.add('b')
    set.delete('b')
    const bytes = editArtifact(serializeSnapshotSet(set, stringCodec), {
      sections: { 3: (deltas) => deltas.fill(0, 2, 3) },
    })

    expect(() => deserializeSnapshotSet(bytes, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'HISTORY_NOT_STRICTLY_INCREASING' }),
    )
  })

  it('rejects zero and negative zero through decoded SameValueZero equality', () => {
    const bytes = serializeSnapshotSet(snapshotSet([1, 2]), uint32Codec)
    const codec = {
      encode: uint32Codec.encode,
      decode: (input: Uint8Array) => {
        const decoded = uint32Codec.decode(input)

        return { value: decoded.value === 1 ? 0 : -0, bytesRead: decoded.bytesRead }
      },
    }

    expect(() => deserializeSnapshotSet(bytes, { codec })).toThrow(expect.objectContaining({ code: 'DUPLICATE_VALUE' }))
  })

  it('rejects a snapshot identity above the carried version', () => {
    const set = snapshotSet(['a'])

    set.createSnapshot()
    const bytes = editArtifact(serializeSnapshotSet(set, stringCodec), {
      sections: { 4: (snapshots) => snapshots.fill(3, 0, 1) },
    })

    expect(() => deserializeSnapshotSet(bytes, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'SNAPSHOT_EXCEEDS_VERSION' }),
    )
  })

  it('rejects a history-length sum mismatch before decoding values', () => {
    const bytes = editArtifact(serializeSnapshotSet(snapshotSet(['a', 'b']), stringCodec), {
      sections: { 2: (lengths) => lengths.fill(2, 1, 2) },
    })
    const decode = vi.fn<typeof stringCodec.decode>(stringCodec.decode)

    expect(() => deserializeSnapshotSet(bytes, { codec: { encode: stringCodec.encode, decode } })).toThrow(
      expect.objectContaining({ code: 'VALUES_HISTORY_LENGTH_MISMATCH' }),
    )
    expect(decode).not.toHaveBeenCalled()
  })

  it('enforces the total-toggle decode budget before materializing values', () => {
    const bytes = editArtifact(serializeSnapshotSet(snapshotSet<string>(), stringCodec), {
      header: (header) => header.setUint32(8, 4_000_001, true),
    })
    const decode = vi.fn<typeof stringCodec.decode>(stringCodec.decode)

    expect(() => deserializeSnapshotSet(bytes, { codec: { encode: stringCodec.encode, decode } })).toThrow(
      expect.objectContaining({ code: 'DECODE_BUDGET_EXCEEDED' }),
    )
    expect(decode).not.toHaveBeenCalled()
  })

  it('rejects non-injective codecs before emitting an artifact', () => {
    const codec = {
      encode: () => Uint8Array.of(1),
      decode: () => ({ value: '', bytesRead: 1 }),
    }

    expect(() => serializeSnapshotSet(snapshotSet(['a', 'b']), codec)).toThrow(
      expect.objectContaining<Partial<SnapshotSetInvalidInputError>>({ code: 'NON_INJECTIVE_CODEC' }),
    )
  })

  it('maps a codec encode failure to the package invalid-input contract', () => {
    const codec = {
      encode: () => {
        throw new Error('codec stopped')
      },
      decode: stringCodec.decode,
    }

    expect(() => serializeSnapshotSet(snapshotSet(['a']), codec)).toThrow(
      expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('codec stopped') }),
    )
  })

  it('uses explicit rename failures in both directions', () => {
    const set = snapshotSet(['a'])
    const json = serializeSnapshotSetJson(set)
    const binary = serializeSnapshotSet(set, stringCodec)

    expect(() => deserializeSnapshotSet(json, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'WRONG_FORMAT' }),
    )
    expect(() => deserializeSnapshotSetJson(binary)).toThrow(expect.objectContaining({ code: 'WRONG_FORMAT' }))
  })

  it('writes an integrity section on request and still round-trips', () => {
    const checked = serializeSnapshotSet(snapshotSet(['a']), stringCodec, { integrity: true })

    expect(inspectEnvelope(checked).integrity).toBe(true)
    expect(deserializeSnapshotSet(checked, { codec: stringCodec }).size).toBe(1)
  })

  it('treats a missing element codec as a caller contract violation in both directions', () => {
    const set = snapshotSet(['a'])
    const bytes = serializeSnapshotSet(set, stringCodec)

    expect(() => serializeSnapshotSet(set, undefined as unknown as typeof stringCodec)).toThrow(
      expect.objectContaining<Partial<SnapshotSetInvalidInputError>>({ code: 'MISSING_ELEMENT_CODEC' }),
    )
    expect(() => deserializeSnapshotSet(bytes, {} as unknown as { codec: typeof stringCodec })).toThrow(
      expect.objectContaining<Partial<SnapshotSetInvalidInputError>>({ code: 'MISSING_ELEMENT_CODEC' }),
    )
    expect(() => deserializeSnapshotSet(bytes, {} as unknown as { codec: typeof stringCodec })).toThrow(
      SnapshotSetInvalidInputError,
    )
    expect(SNAPSHOT_SET_PARSE_ERROR_CODES).not.toContain('MISSING_ELEMENT_CODEC')
    expect(SNAPSHOT_SET_INVALID_INPUT_ERROR_CODES).toContain('MISSING_ELEMENT_CODEC')
  })

  it('lists every binary parse code once', () => {
    expect(new Set(SNAPSHOT_SET_PARSE_ERROR_CODES).size).toBe(SNAPSHOT_SET_PARSE_ERROR_CODES.length)
  })

  it('matches the version-chain golden fixture', async () => {
    const set = snapshotSet(['alpha', 'beta', 'gamma'])

    set.createSnapshot()
    set.delete('beta')
    set.createSnapshot()
    const fixture = new Uint8Array(await readFile(new URL('../fixtures/golden/version-chain.bin', import.meta.url)))

    expect(serializeSnapshotSet(set, stringCodec)).toEqual(withCurrentProducerVersion(fixture))
    expect(deserializeSnapshotSet(fixture, { codec: stringCodec }).size).toBe(set.size)
  })
})

function deserializeStringSet(value: unknown): unknown {
  return deserializeSnapshotSet(value, { codec: stringCodec })
}

describe('deserializeSnapshotSet', () => {
  const sample = serializeSnapshotSet(snapshotSet(['a', 'b']), stringCodec)
  const deserialize = deserializeStringSet
  const failingCodec = {
    encode: stringCodec.encode,
    decode: (): never => {
      throw new TypeError('codec stopped')
    },
  }
  const rows = wireConformanceRows({
    sample,
    deserialize,
    probes: {
      'invalid-codec-result': () => deserializeSnapshotSet(sample, { codec: failingCodec }),
      'decode-budget-exceeded': () =>
        deserialize(editArtifact(sample, { header: (header) => header.setUint32(4, 1_000_001, true) })),
      'unknown-kind': () => deserialize(editArtifact(sample, { header: (header) => header.setUint8(0, 0xee) })),
    },
  })

  it.each(rows)('raises %s as a knotkit/snapshot-set parse error', (code, probe) => {
    expect(captureError(probe)).toMatchObject({ _tag: 'ParseError', moduleName: 'knotkit/snapshot-set', code })
  })
})

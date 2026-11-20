import { readFile } from 'node:fs/promises'
import { serializeEnvelope, stringCodec, uint32Codec } from 'knotkit/wire'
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

    // The package header follows the 16-byte envelope prefix: history width, then length width.
    expect(bytes[17]).toBe(8)
    expect(bytes[18]).toBe(1)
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
    const bytes = serializeSnapshotSet(snapshotSet(['a', 'b']), stringCodec)
    const offset = sectionOffset(bytes, 3)
    bytes[offset] = 2
    bytes[offset + 1] = 1

    expect(() => deserializeSnapshotSet(bytes, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'HISTORY_ORDER_VIOLATION' }),
    )
  })

  it('rejects a toggle version above the carried version while expanding delta runs', () => {
    const bytes = serializeSnapshotSet(snapshotSet(['a', 'b']), stringCodec)
    bytes[sectionOffset(bytes, 3) + 1] = 200

    expect(() => deserializeSnapshotSet(bytes, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'HISTORY_EXCEEDS_VERSION' }),
    )
  })

  it('rejects a repeated toggle version while expanding delta runs', () => {
    const set = snapshotSet<string>(['a'])
    set.add('b')
    set.delete('b')
    const bytes = serializeSnapshotSet(set, stringCodec)
    bytes[sectionOffset(bytes, 3) + 2] = 0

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
    const bytes = serializeSnapshotSet(set, stringCodec)
    bytes[sectionOffset(bytes, 4)] = 3

    expect(() => deserializeSnapshotSet(bytes, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'SNAPSHOT_EXCEEDS_VERSION' }),
    )
  })

  it('rejects a history-length sum mismatch before decoding values', () => {
    const bytes = serializeSnapshotSet(snapshotSet(['a', 'b']), stringCodec)
    const lengthOffset = sectionOffset(bytes, 2)
    bytes[lengthOffset + 1] = 2
    const decode = vi.fn<typeof stringCodec.decode>(stringCodec.decode)

    expect(() => deserializeSnapshotSet(bytes, { codec: { encode: stringCodec.encode, decode } })).toThrow(
      expect.objectContaining({ code: 'VALUES_HISTORY_LENGTH_MISMATCH' }),
    )
    expect(decode).not.toHaveBeenCalled()
  })

  it('enforces the total-toggle decode budget before materializing values', () => {
    const bytes = serializeSnapshotSet(snapshotSet<string>(), stringCodec)
    new DataView(bytes.buffer).setUint32(24, 4_000_001, true)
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

  it('rejects foreign magic and verifies optional integrity metadata', () => {
    const foreign = serializeEnvelope({
      magic: Uint8Array.of(0x4b, 0x4b, 0x48, 0x50),
      payloadVersion: 1,
      packageHeader: new Uint8Array(32),
      sections: [],
    })
    expect(() => deserializeSnapshotSet(foreign, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'INVALID_MAGIC' }),
    )

    const checked = serializeSnapshotSet(snapshotSet(['a']), stringCodec, { integrity: true })
    checked[16] ^= 1
    expect(() => deserializeSnapshotSet(checked, { codec: stringCodec })).toThrow(
      expect.objectContaining({ code: 'INTEGRITY_MISMATCH' }),
    )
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
    expect(SNAPSHOT_SET_PARSE_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'INVALID_MAGIC',
        'UNSUPPORTED_PAYLOAD_VERSION',
        'INVALID_SECTION_GEOMETRY',
        'INVALID_CODEC_RESULT',
        'DECODE_BUDGET_EXCEEDED',
        'UNSTABLE_BUFFER',
        'WRONG_FORMAT',
        'INTEGRITY_MISMATCH',
      ]),
    )
  })

  it('matches the version-chain golden fixture', async () => {
    const set = snapshotSet(['alpha', 'beta', 'gamma'])
    set.createSnapshot()
    set.delete('beta')
    set.createSnapshot()
    const fixture = new Uint8Array(await readFile(new URL('../fixtures/golden/version-chain.bin', import.meta.url)))

    expect(serializeSnapshotSet(set, stringCodec)).toEqual(fixture)
  })
})

function sectionOffset(bytes: Uint8Array, tag: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const sectionCount = view.getUint16(6, true)
  const directoryStart = 16 + view.getUint16(8, true)
  for (let index = 0; index < sectionCount; index += 1) {
    const directoryOffset = directoryStart + index * 12
    if (view.getUint8(directoryOffset) === tag) {
      return view.getUint32(directoryOffset + 4, true)
    }
  }
  throw new Error(`Missing section tag ${tag}`)
}

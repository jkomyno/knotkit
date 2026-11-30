import { editArtifact, wireConformanceRows } from 'knotkit/testing'
import { KNOTKIT_PACKAGE_VERSION, inspectEnvelope, serializeEnvelope, writeSemver } from 'knotkit/wire'
import { describe, expect, it } from 'bun:test'
import { BITSET_MAX_ID, denseBitset, roaringBitset } from '../../src'
import { BITSET_MAX_DECODE_DENSE_BYTES, deserializeBitset, serializeBitset } from '../../src/wire'
import { captureError, factories, invalidInput, parseFailure, sortedIds } from './helpers/harness'

const IDS_PER_CHUNK = 65_536
const DENSE_CHUNK_BITMAP_BYTES = 8192
const CHUNK_CARDINALITY_BYTES = 4

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x42, 0x53)

function craft(input: {
  readonly kindTag: number
  readonly keys: readonly number[]
  readonly cardinalities: readonly number[]
  readonly containers: Uint8Array
  readonly keyBytes?: Uint8Array
}): Uint8Array {
  const keyBytes = input.keyBytes ?? new Uint8Array(input.keys.length * 2)
  const keyView = new DataView(keyBytes.buffer)

  if (input.keyBytes === undefined) {
    input.keys.forEach((key, index) => keyView.setUint16(index * 2, key, true))
  }

  const cardinalityBytes = new Uint8Array(input.cardinalities.length * 4)
  const cardinalityView = new DataView(cardinalityBytes.buffer)

  input.cardinalities.forEach((value, index) => cardinalityView.setUint32(index * 4, value, true))

  const header = new Uint8Array(8)

  header[0] = input.kindTag
  writeSemver(new DataView(header.buffer), 2, KNOTKIT_PACKAGE_VERSION)

  return serializeEnvelope({
    magic: MAGIC,
    payloadVersion: 1,
    packageHeader: header,
    sections: [
      { tag: 1, bytes: keyBytes },
      { tag: 2, bytes: cardinalityBytes },
      { tag: 3, bytes: input.containers },
    ],
  })
}

function arrayContainers(ids: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(ids.length * 2)
  const view = new DataView(bytes.buffer)

  ids.forEach((id, index) => view.setUint16(index * 2, id, true))
  return bytes
}

describe.each(factories)('%s serialization round trip', (kind, create) => {
  it('preserves kind, size, order, and order statistics', () => {
    const shared: readonly (readonly number[])[] = [
      [],
      [0],
      [65_535, 65_536, 65_537],
      [0, 1, 2, 65_536, 131_072],
      Array.from({ length: 5000 }, (_, index) => index * 3),
    ]
    const cases = kind === 'dense' ? shared : [...shared, [BITSET_MAX_ID]]

    for (const ids of cases) {
      const original = create({ items: ids })
      const restored = deserializeBitset(serializeBitset(original))

      expect(restored.kind).toBe(kind)
      expect(restored.size).toBe(original.size)
      expect([...restored]).toStrictEqual(sortedIds(new Set(ids)))
      expect(restored.equals(original)).toBe(true)

      expect(restored.rank(BITSET_MAX_ID)).toBe(original.size)
    }
  })

  it('round-trips the other layout through a copy', () => {
    const source = kind === 'dense' ? roaringBitset({ items: [1, 2, 3] }) : denseBitset({ items: [1, 2, 3] })
    const restored = deserializeBitset(serializeBitset(create({ items: source })))

    expect(restored.kind).toBe(kind)
    expect([...restored]).toStrictEqual([1, 2, 3])
  })

  it('writes an integrity section on request and still round-trips', () => {
    const set = create({ items: [1, 2] })
    const checked = serializeBitset(set, { integrity: true })

    expect(inspectEnvelope(checked).integrity).toBe(true)
    expect(deserializeBitset(checked).size).toBe(2)
  })

  const sample = serializeBitset(create({ items: [1, 70_000] }))
  const rows = wireConformanceRows({
    sample,
    deserialize: (value) => deserializeBitset(value as Uint8Array),
    probes: {
      'invalid-codec-result': 'unreachable',
      'decode-budget-exceeded': () =>
        deserializeBitset(craft({ kindTag: 2, keys: [8192], cardinalities: [1], containers: arrayContainers([0]) })),
      'unknown-kind': () => deserializeBitset(editArtifact(sample, { header: (header) => header.setUint8(0, 0xee) })),
    },
  })

  it.each(rows)('raises %s as a knotkit/bitset parse error', (code, probe) => {
    expect(captureError(probe)).toStrictEqual(parseFailure(code))
  })
})

describe('deserializeBitset failures', () => {
  it('rejects a header that is not the expected shape', () => {
    const bytes = editArtifact(serializeBitset(roaringBitset({ items: [1] })), {
      header: (header) => header.setUint8(1, 1),
    })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_PACKAGE_HEADER'))
  })

  it('rejects chunk keys that do not increase', () => {
    const bytes = craft({ kindTag: 1, keys: [1, 1], cardinalities: [1, 1], containers: arrayContainers([1, 2]) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_ID_SEQUENCE'))
  })

  it('rejects a cardinality no chunk can hold', () => {
    const bytes = craft({ kindTag: 1, keys: [0], cardinalities: [0], containers: new Uint8Array(0) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('CARDINALITY_MISMATCH'))
  })

  it('rejects a bitmap whose contents contradict its cardinality', () => {
    const bytes = craft({ kindTag: 1, keys: [0], cardinalities: [4097], containers: new Uint8Array(8192) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('CARDINALITY_MISMATCH'))
  })

  it('rejects array-container ids that do not increase', () => {
    const bytes = craft({ kindTag: 1, keys: [0], cardinalities: [2], containers: arrayContainers([9, 4]) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_ID_SEQUENCE'))
  })

  it('rejects containers whose length contradicts the cardinalities', () => {
    const bytes = craft({ kindTag: 1, keys: [0], cardinalities: [2], containers: arrayContainers([4]) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_SECTION_GEOMETRY'))
  })

  it('rejects a key section that is not whole 16-bit fields', () => {
    const bytes = craft({
      kindTag: 1,
      keys: [],
      keyBytes: new Uint8Array(3),
      cardinalities: [1],
      containers: arrayContainers([4]),
    })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_SECTION_GEOMETRY'))
  })

  it('rejects key and cardinality tables of different lengths', () => {
    const bytes = craft({ kindTag: 1, keys: [0, 1], cardinalities: [1], containers: arrayContainers([4]) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_SECTION_GEOMETRY'))
  })

  it('rejects a cardinality above the ids one chunk holds', () => {
    const bytes = craft({ kindTag: 1, keys: [0], cardinalities: [65_537], containers: new Uint8Array(8192) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('CARDINALITY_MISMATCH'))
  })

  it('refuses a dense payload that would span more than the decode budget', () => {
    const bytes = craft({ kindTag: 2, keys: [8192], cardinalities: [1], containers: arrayContainers([0]) })

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('DECODE_BUDGET_EXCEEDED'))
  })

  it('decodes one far id without allocating the span', () => {
    const bytes = serializeBitset(roaringBitset({ items: [BITSET_MAX_ID] }))
    const restored = deserializeBitset(bytes)

    expect(restored.size).toBe(1)
    expect(restored.at(0)).toBe(BITSET_MAX_ID)
  })

  it('rejects an object this package did not produce', () => {
    expect(captureError(() => serializeBitset({ kind: 'roaring', size: 0 } as never))).toStrictEqual(
      invalidInput('FOREIGN_BITSET'),
    )
  })
})

describe('serializeBitset limits', () => {
  it('refuses to write a dense bitset its own decoder would refuse', () => {
    const chunksWithinBudget = Math.floor(
      BITSET_MAX_DECODE_DENSE_BYTES / (DENSE_CHUNK_BITMAP_BYTES + CHUNK_CARDINALITY_BYTES),
    )
    const firstOverBudget = chunksWithinBudget * IDS_PER_CHUNK
    const bitset = denseBitset({ items: [firstOverBudget] })

    expect(captureError(() => serializeBitset(bitset))).toStrictEqual(invalidInput('SERIALIZATION_LIMIT_EXCEEDED'))
    expect(deserializeBitset(serializeBitset(roaringBitset({ items: bitset })))).toBeDefined()
  })
})

describe('artifact layout', () => {
  it('writes two bytes per id below the crossover and an 8 KB bitmap above it', () => {
    const empty = serializeBitset(roaringBitset()).byteLength
    const oneChunk = serializeBitset(roaringBitset({ items: [7] })).byteLength
    const thousandMore = serializeBitset(roaringBitset({ items: Array.from({ length: 1001 }, (_, index) => index) }))
    const fiveThousand = serializeBitset(roaringBitset({ items: Array.from({ length: 5000 }, (_, index) => index) }))

    expect(Math.abs(thousandMore.byteLength - oneChunk - 2000)).toBeLessThan(8)
    expect(Math.abs(fiveThousand.byteLength - oneChunk - (8192 - 2))).toBeLessThan(8)
    expect(oneChunk).toBeGreaterThan(empty)
  })

  it('writes the same bytes for both layouts apart from the kind tag', () => {
    const ids = [0, 1, 65_536, ...Array.from({ length: 5000 }, (_, index) => 200_000 + index)]
    const roaring = serializeBitset(roaringBitset({ items: ids }))
    const dense = serializeBitset(denseBitset({ items: ids }))

    expect(dense.byteLength).toBe(roaring.byteLength)
    expect(inspectEnvelope(dense).packageHeader[0]).not.toBe(inspectEnvelope(roaring).packageHeader[0])
    const differing = dense.reduce((count, byte, index) => count + (byte === roaring[index] ? 0 : 1), 0)

    expect(differing).toBe(1)
  })
})

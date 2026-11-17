import { serializeEnvelope, writeSemver } from '@knotkit/wire'
import { describe, expect, it } from 'vitest'
import {
  BITSET_MAX_ID,
  BITSET_PACKAGE_VERSION,
  denseBitset,
  deserializeBitset,
  roaringBitset,
  serializeBitset,
} from 'src'
import { captureError, factories, invalidInput, parseFailure, sortedIds } from './helpers/harness'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x42, 0x53)

/** Offset of the kind tag: the first byte of the package header, after the 16-byte envelope prefix. */
const KIND_TAG_OFFSET = 16

/** Craft an artifact from raw parts, so a malformed payload is a value rather than a byte offset. */
function craft(input: {
  readonly kindTag: number
  readonly keys: readonly number[]
  readonly cardinalities: readonly number[]
  readonly containers: Uint8Array
  /** Raw key-section bytes, for a section whose geometry the key list cannot express. */
  readonly keyBytes?: Uint8Array
}): Uint8Array {
  const keyBytes = input.keyBytes ?? new Uint8Array(input.keys.length * 2)
  const keyView = new DataView(keyBytes.buffer)
  if (input.keyBytes === undefined) input.keys.forEach((key, index) => keyView.setUint16(index * 2, key, true))

  const cardinalityBytes = new Uint8Array(input.cardinalities.length * 4)
  const cardinalityView = new DataView(cardinalityBytes.buffer)
  input.cardinalities.forEach((value, index) => cardinalityView.setUint32(index * 4, value, true))

  const header = new Uint8Array(8)
  header[0] = input.kindTag
  writeSemver(new DataView(header.buffer), 2, BITSET_PACKAGE_VERSION)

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

/** Encode sorted array-container ids as the container section. */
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
    // A `dense` set over a far id would span the whole domain, which the decode
    // budget refuses on both sides; the far-id round trip is a `roaring` case.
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

  it('preserves the first and last id of every non-empty artifact', () => {
    // A `dense` set over a far id spans the whole domain, which the encode budget refuses by design.
    const cases = kind === 'dense' ? [[0], [4, 9, 65_536]] : [[0], [BITSET_MAX_ID], [4, 9, 65_536]]

    for (const ids of cases) {
      const original = create({ items: ids })
      const restored = deserializeBitset(serializeBitset(original))

      expect(restored.at(0)).toBe(original.at(0))
      expect(restored.at(-1)).toBe(original.at(-1))
    }
  })

  it('round-trips the other layout through a copy', () => {
    const source = kind === 'dense' ? roaringBitset({ items: [1, 2, 3] }) : denseBitset({ items: [1, 2, 3] })
    const restored = deserializeBitset(serializeBitset(create({ items: source })))

    expect(restored.kind).toBe(kind)
    expect([...restored]).toStrictEqual([1, 2, 3])
  })

  it('writes and verifies an integrity section', () => {
    // 5000 ids give an 8 KB bitmap container, so the tail is container bytes
    // rather than the integrity field or its padding.
    const bytes = serializeBitset(create({ items: Array.from({ length: 5000 }, (_, index) => index) }), {
      integrity: true,
    })
    const damaged = bytes.slice()
    damaged[damaged.length - 20] ^= 0xff
    expect(deserializeBitset(serializeBitset(create({ items: [1, 2] }), { integrity: true })).size).toBe(2)
    expect(captureError(() => deserializeBitset(damaged))).toStrictEqual(parseFailure('INTEGRITY_MISMATCH'))
  })

  it('rejects a foreign buffer instead of reading it', () => {
    const bytes = serializeBitset(create({ items: [1] })).slice()
    bytes[0] = 0

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_MAGIC'))
  })
})

describe('deserializeBitset failures', () => {
  it('rejects an unsupported payload version', () => {
    const bytes = serializeBitset(roaringBitset({ items: [1] })).slice()
    bytes[5] = 9

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('UNSUPPORTED_PAYLOAD_VERSION'))
  })

  it('rejects a header that is not the expected shape', () => {
    const bytes = serializeBitset(roaringBitset({ items: [1] })).slice()
    bytes[17] = 1

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('INVALID_PACKAGE_HEADER'))
  })

  it('rejects an unknown kind tag', () => {
    const bytes = serializeBitset(roaringBitset({ items: [1] })).slice()
    bytes[16] = 9

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('UNKNOWN_KIND'))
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

  it('rejects a truncated artifact', () => {
    const bytes = serializeBitset(roaringBitset({ items: [1, 2, 3] })).slice(0, 24)

    expect(captureError(() => deserializeBitset(bytes))).toStrictEqual(parseFailure('TRUNCATED_PAYLOAD'))
  })

  it('rejects an object this package did not produce', () => {
    expect(captureError(() => serializeBitset({ kind: 'roaring', size: 0 } as never))).toStrictEqual(
      invalidInput('FOREIGN_BITSET'),
    )
  })
})

describe('serializeBitset limits', () => {
  it('refuses to write a dense bitset its own decoder would refuse', () => {
    // The first chunk past the budget: 64 MiB over 8 KB of bitmap plus 4 bytes of cardinality per chunk.
    const firstOverBudget = Math.floor((64 * 1024 * 1024) / (8192 + 4)) * 65_536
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

    // Sections are padded to an alignment of at most 8 bytes, so sizes are exact up to that slack.
    expect(Math.abs(thousandMore.byteLength - oneChunk - 2000)).toBeLessThan(8)
    expect(Math.abs(fiveThousand.byteLength - oneChunk - (8192 - 2))).toBeLessThan(8)
    expect(oneChunk).toBeGreaterThan(empty)
  })

  it('writes the same bytes for both layouts apart from the kind tag', () => {
    const ids = [0, 1, 65_536, ...Array.from({ length: 5000 }, (_, index) => 200_000 + index)]
    const roaring = serializeBitset(roaringBitset({ items: ids }))
    const dense = serializeBitset(denseBitset({ items: ids }))

    expect(dense.byteLength).toBe(roaring.byteLength)
    expect(dense[KIND_TAG_OFFSET]).not.toBe(roaring[KIND_TAG_OFFSET])
    const differing = dense.reduce((count, byte, index) => count + (byte === roaring[index] ? 0 : 1), 0)
    expect(differing).toBe(1)
  })
})

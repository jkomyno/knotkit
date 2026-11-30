import { editArtifact, wireConformanceRows } from 'knotkit/testing'
import { inspectEnvelope, serializeEnvelope } from 'knotkit/wire'
import { describe, expect, it } from 'bun:test'
import { binaryFuse16StaticFilter, binaryFuse8StaticFilter } from '../../src'
import { deserializeStaticFilter, serializeStaticFilter } from '../../src/wire'
import {
  FINGERPRINTS_SECTION,
  PARAMETERS_SECTION,
  captureError,
  factories,
  invalidInput,
  keys,
  parseFailure,
} from './helpers/harness'

/** A valid artifact for `count` keys with its parameters rewritten through `edit`. */
function withParameters(
  create: (typeof factories)[number][1],
  count: number,
  edit: (view: DataView) => void,
): Uint8Array {
  return editArtifact(serializeStaticFilter(create(keys(count))), {
    sections: {
      [PARAMETERS_SECTION]: (bytes) => {
        edit(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength))
      },
    },
  })
}

describe.each(factories)('%s serialization round trip', (kind, create) => {
  it.each([0, 1, 2, 3, 100, 10_000])('preserves kind, size, byte length, and every answer at %i keys', (count) => {
    const values = keys(count)
    const absent = keys(2_000, 'absent-')
    const original = create(values, { seed: 77n })
    const bytes = serializeStaticFilter(original)
    const restored = deserializeStaticFilter(bytes)

    expect(restored.kind).toBe(kind)
    expect(restored.size).toBe(original.size)
    expect(restored.byteLength).toBe(original.byteLength)
    expect(restored.fingerprintBits).toBe(original.fingerprintBits)
    expect(restored.falsePositiveRateEstimate).toBe(original.falsePositiveRateEstimate)
    expect(values.every((key) => restored.mightContain(key))).toBe(true)
    expect(absent.map((key) => restored.mightContain(key))).toStrictEqual(
      absent.map((key) => original.mightContain(key)),
    )
    expect(serializeStaticFilter(restored)).toStrictEqual(bytes)
  })

  it('writes a 28-byte parameters section and one fingerprint section of byteLength bytes', () => {
    const filter = create(keys(500))
    const { sections } = inspectEnvelope(serializeStaticFilter(filter))

    expect(sections.map((section) => [section.tag, section.bytes.byteLength])).toStrictEqual([
      [PARAMETERS_SECTION, 28],
      [FINGERPRINTS_SECTION, filter.byteLength],
    ])
  })

  it('writes an integrity section on request and still round-trips', () => {
    const checked = serializeStaticFilter(create(keys(40)), { integrity: true })

    expect(inspectEnvelope(checked).integrity).toBe(true)
    expect(deserializeStaticFilter(checked).size).toBe(40)
  })

  it('owns its bytes, so writes to the artifact after decoding change nothing', () => {
    const values = keys(200)
    const bytes = serializeStaticFilter(create(values))
    const restored = deserializeStaticFilter(bytes)

    bytes.fill(0)

    expect(values.every((key) => restored.mightContain(key))).toBe(true)
  })

  const sample = serializeStaticFilter(create(keys(10)))
  const rows = wireConformanceRows({
    sample,
    deserialize: (value) => deserializeStaticFilter(value as Uint8Array),
    probes: {
      'invalid-codec-result': 'unreachable',
      'decode-budget-exceeded': 'unreachable',
      'unknown-kind': () =>
        deserializeStaticFilter(editArtifact(sample, { header: (header) => header.setUint8(0, 0xee) })),
    },
  })

  it.each(rows)('raises %s as a knotkit/static-filter parse error', (code, probe) => {
    expect(captureError(probe)).toStrictEqual(parseFailure(code))
  })

  it.each([
    [
      'a parameters section one byte short',
      () => editArtifact(sample, { sections: { [PARAMETERS_SECTION]: (bytes) => bytes.subarray(0, -1) } }),
    ],
    [
      'a fingerprint section one byte short',
      () => editArtifact(sample, { sections: { [FINGERPRINTS_SECTION]: (bytes) => bytes.subarray(0, -1) } }),
    ],
    [
      'a fingerprint section one slot long',
      () =>
        editArtifact(sample, {
          sections: { [FINGERPRINTS_SECTION]: (bytes) => new Uint8Array(bytes.byteLength + bytes.byteLength / 12) },
        }),
    ],
    [
      'a segment length that is not a power of two',
      () => withParameters(create, 10, (view) => view.setUint32(20, 12, true)),
    ],
    ['a segment length below 4', () => withParameters(create, 10, (view) => view.setUint32(20, 2, true))],
    ['a segment length past 2^18', () => withParameters(create, 10, (view) => view.setUint32(20, 1 << 19, true))],
    ['a segment count length of 0', () => withParameters(create, 10, (view) => view.setUint32(24, 0, true))],
    [
      'a segment count length that is not a multiple of the segment length',
      () => withParameters(create, 10, (view) => view.setUint32(24, view.getUint32(24, true) + 1, true)),
    ],
    [
      'a segment count length that disagrees with the fingerprint section',
      () => withParameters(create, 10, (view) => view.setUint32(24, view.getUint32(24, true) * 2, true)),
    ],
    ['more keys than slots', () => withParameters(create, 10, (view) => view.setUint32(16, 10_000, true))],
    [
      'more keys than one filter holds',
      () => withParameters(create, 10, (view) => view.setUint32(16, 0xffff_ffff, true)),
    ],
    [
      'an attempt seed no attempt draws',
      () => withParameters(create, 10, (view) => view.setBigUint64(8, 12_345n, true)),
    ],
    [
      'a seed that does not draw the attempt seed',
      () => withParameters(create, 10, (view) => view.setBigUint64(0, 1n, true)),
    ],
    ['an empty filter with a segment length', () => withParameters(create, 0, (view) => view.setUint32(20, 4, true))],
    ['an empty filter with slots', () => withParameters(create, 0, (view) => view.setUint32(24, 4, true))],
    [
      'an empty filter with fingerprint bytes',
      () =>
        editArtifact(serializeStaticFilter(create([])), {
          sections: { [FINGERPRINTS_SECTION]: () => new Uint8Array(4) },
        }),
    ],
    [
      'a non-empty geometry with a key count of 0',
      () => withParameters(create, 10, (view) => view.setUint32(16, 0, true)),
    ],
  ])('rejects %s as CORRUPT_FILTER_PAYLOAD', (_label, build) => {
    expect(captureError(() => deserializeStaticFilter(build()))).toStrictEqual(parseFailure('CORRUPT_FILTER_PAYLOAD'))
  })

  it('rejects a header with a nonzero reserved byte as INVALID_PACKAGE_HEADER', () => {
    const bytes = editArtifact(sample, { header: (header) => header.setUint8(1, 1) })

    expect(captureError(() => deserializeStaticFilter(bytes))).toStrictEqual(parseFailure('INVALID_PACKAGE_HEADER'))
  })

  it.each([PARAMETERS_SECTION, FINGERPRINTS_SECTION])(
    'rejects an artifact without section %i as INVALID_SECTION_GEOMETRY',
    (missing) => {
      const parts = inspectEnvelope(sample)
      const bytes = serializeEnvelope({
        ...parts,
        sections: parts.sections.filter((section) => section.tag !== missing),
      })

      expect(captureError(() => deserializeStaticFilter(bytes))).toStrictEqual(parseFailure('INVALID_SECTION_GEOMETRY'))
    },
  )
})

describe('deserializeStaticFilter', () => {
  it('rejects a binary-fuse-8 payload relabelled binary-fuse-16, whose fingerprint section is half the length', () => {
    const bytes = editArtifact(serializeStaticFilter(binaryFuse8StaticFilter(keys(100))), {
      header: (header) => header.setUint8(0, 2),
    })

    expect(captureError(() => deserializeStaticFilter(bytes))).toStrictEqual(parseFailure('CORRUPT_FILTER_PAYLOAD'))
  })

  it('stores 16-bit fingerprints little-endian', () => {
    const filter = binaryFuse16StaticFilter(keys(100))
    const swapped = editArtifact(serializeStaticFilter(filter), {
      sections: {
        [FINGERPRINTS_SECTION]: (bytes) => {
          for (let offset = 0; offset < bytes.byteLength; offset += 2) {
            const low = bytes[offset]

            bytes[offset] = bytes[offset + 1]
            bytes[offset + 1] = low
          }
        },
      },
    })
    const restored = deserializeStaticFilter(swapped)

    expect(keys(100).filter((key) => restored.mightContain(key)).length).toBeLessThan(100)
  })
})

describe('serializeStaticFilter', () => {
  it('rejects an object this package did not produce as FOREIGN_STATIC_FILTER', () => {
    const impostor = { ...binaryFuse8StaticFilter(keys(3)) }

    expect(captureError(() => serializeStaticFilter(impostor))).toStrictEqual(invalidInput('FOREIGN_STATIC_FILTER'))
  })
})

import { editArtifact, wireConformanceRows } from 'knotkit/testing'
import { inspectEnvelope } from 'knotkit/wire'
import { describe, expect, it } from 'vitest'
import { restartPointSortedBlock } from '../../src'
import { deserializeSortedBlock, serializeSortedBlock } from '../../src/wire'
import {
  captureError,
  factories,
  invalidInput,
  parseFailure,
  plain,
  RESTART_INTERVALS,
  stringEntries,
  text,
  utf8,
} from './helpers/harness'
import { type RawPayload, rawPayload, whole } from './helpers/payload'

const BLOCK_SECTION = 1

const fruit = stringEntries([
  ['apple', 'red'],
  ['apricot', 'orange'],
  ['banana', 'yellow'],
  ['blueberry', 'blue'],
  ['cherry', 'dark red'],
])

/** A valid artifact whose block section is replaced by `payload`. */
function withPayload(payload: Uint8Array): Uint8Array {
  const sample = serializeSortedBlock(restartPointSortedBlock([]))
  return editArtifact(sample, { sections: { [BLOCK_SECTION]: () => payload } })
}

function decodeRaw(input: RawPayload): unknown {
  return captureError(() => deserializeSortedBlock(withPayload(rawPayload(input))))
}

describe.each(factories)('%s serialization round trip', (kind, create) => {
  it.each(RESTART_INTERVALS)('preserves kind, entries, and byte length at restart interval %i', (restartInterval) => {
    for (const entries of [[], fruit, fruit.slice(0, 1)]) {
      const original = create(entries, { restartInterval })
      const restored = deserializeSortedBlock(serializeSortedBlock(original))

      expect(restored.kind).toBe(kind)
      expect(restored.size).toBe(original.size)
      expect(restored.byteLength).toBe(original.byteLength)
      expect(plain(restored)).toStrictEqual(plain(original))
      expect(restored.firstKey).toStrictEqual(original.firstKey)
      expect(restored.lastKey).toStrictEqual(original.lastKey)
    }
  })

  it('writes the block payload unchanged as its one section', () => {
    const block = create(fruit, { restartInterval: 2 })
    const { sections } = inspectEnvelope(serializeSortedBlock(block))

    expect(sections).toHaveLength(1)
    expect(sections[0].bytes.byteLength).toBe(block.byteLength)
  })

  it('writes an integrity section on request and still round-trips', () => {
    const checked = serializeSortedBlock(create(fruit), { integrity: true })

    expect(inspectEnvelope(checked).integrity).toBe(true)
    expect(deserializeSortedBlock(checked).size).toBe(5)
  })

  it('owns its bytes, so writes to the artifact after decoding change nothing', () => {
    const bytes = serializeSortedBlock(create(fruit))
    const restored = deserializeSortedBlock(bytes)
    bytes.fill(0)

    expect(text(restored.get(utf8('banana')))).toBe('yellow')
  })

  it('copies typed arrays whose slice returns a view and returns independent values', () => {
    // Node Buffer has the same slice semantics.
    class ViewBytes extends Uint8Array<ArrayBuffer> {
      override slice(start?: number, end?: number): Uint8Array<ArrayBuffer> {
        return this.subarray(start, end)
      }
    }
    const bytes = ViewBytes.from(serializeSortedBlock(create(fruit)))
    const block = deserializeSortedBlock(bytes)
    const key = utf8('banana')
    block.get(key)!.fill(0)
    expect(text(block.get(key))).toBe('yellow')
    bytes.fill(0)
    expect(text(block.get(key))).toBe('yellow')
  })

  const sample = serializeSortedBlock(create(fruit))
  const rows = wireConformanceRows({
    sample,
    deserialize: (value) => deserializeSortedBlock(value as Uint8Array),
    probes: {
      'invalid-codec-result': 'unreachable',
      'decode-budget-exceeded': 'unreachable',
      'unknown-kind': () =>
        deserializeSortedBlock(editArtifact(sample, { header: (header) => header.setUint8(0, 0xee) })),
    },
  })

  it.each(rows)('raises %s as a knotkit/sorted-block parse error', (code, probe) => {
    expect(captureError(probe)).toStrictEqual(parseFailure(code))
  })
})

describe('deserializeSortedBlock failures', () => {
  it('rejects a header with a nonzero reserved byte', () => {
    const bytes = editArtifact(serializeSortedBlock(restartPointSortedBlock(fruit)), {
      header: (header) => header.setUint8(1, 1),
    })

    expect(captureError(() => deserializeSortedBlock(bytes))).toStrictEqual(parseFailure('INVALID_PACKAGE_HEADER'))
  })

  it('decodes a hand-built payload whose keys share prefixes and whose restarts are irregular', () => {
    const payload = rawPayload({
      entries: [
        whole([1, 2], [9]),
        { shared: 2, suffix: [3], value: [] },
        whole([1, 3]),
        { shared: 1, suffix: [4], value: [7] },
      ],
      restartEntries: [0, 2],
    })
    const block = deserializeSortedBlock(withPayload(payload))

    expect(plain(block)).toStrictEqual([
      [[1, 2], [9]],
      [[1, 2, 3], []],
      [[1, 3], []],
      [[1, 4], [7]],
    ])
    expect(block.get(Uint8Array.of(1, 2, 3))).toStrictEqual(new Uint8Array(0))
  })

  it.each([
    [
      'a payload shorter than the trailer',
      () => captureError(() => deserializeSortedBlock(withPayload(new Uint8Array(7)))),
    ],
    ['more restart points than the payload holds', () => decodeRaw({ entries: [whole([1])], restartCount: 1_000 })],
    ['entries with no restart point', () => decodeRaw({ entries: [whole([1])], restartOffsets: [] })],
    ['restart points with no entries', () => decodeRaw({ entries: [], restartOffsets: [0], entryCount: 0 })],
    ['an entry count above the entries', () => decodeRaw({ entries: [whole([1])], entryCount: 2 })],
    ['an entry count below the entries', () => decodeRaw({ entries: [whole([1]), whole([2])], entryCount: 1 })],
    [
      'a first restart offset that is not 0',
      () => decodeRaw({ entries: [whole([1]), whole([2])], restartOffsets: [4] }),
    ],
    [
      'restart offsets that do not ascend',
      () => decodeRaw({ entries: [whole([1]), whole([2]), whole([3])], restartOffsets: [0, 4, 4] }),
    ],
    [
      'a restart offset past the entries',
      () => decodeRaw({ entries: [whole([1]), whole([2])], restartOffsets: [0, 99] }),
    ],
    [
      'a restart offset inside an entry',
      () => decodeRaw({ entries: [whole([1, 1, 1]), whole([2])], restartOffsets: [0, 2] }),
    ],
    [
      'a restart offset inside the last entry',
      () => decodeRaw({ entries: [whole([1]), whole([2, 2, 2])], restartOffsets: [0, 6] }),
    ],
    [
      'a restart entry that shares bytes',
      () => decodeRaw({ entries: [whole([1, 2]), { shared: 1, suffix: [3], value: [] }] }),
    ],
    [
      'a shared prefix longer than the previous key',
      () => decodeRaw({ entries: [whole([1]), { shared: 2, suffix: [3], value: [] }], restartEntries: [0] }),
    ],
    [
      'a repeated key',
      () => decodeRaw({ entries: [whole([1, 2]), { shared: 2, suffix: [], value: [] }], restartEntries: [0] }),
    ],
    ['keys out of order across restarts', () => decodeRaw({ entries: [whole([2]), whole([1])] })],
    [
      'keys out of order after a shared prefix',
      () => decodeRaw({ entries: [whole([1, 5]), { shared: 1, suffix: [4, 9], value: [] }], restartEntries: [0] }),
    ],
  ])('rejects %s as CORRUPT_BLOCK_PAYLOAD', (_label, probe) => {
    expect(probe()).toStrictEqual(parseFailure('CORRUPT_BLOCK_PAYLOAD'))
  })

  it.each([
    ['a truncated varint', [0x80]],
    ['an overlong varint', [0x00, 0x81, 0x00, 0x00]],
    ['a varint wider than 32 bits', [0x00, 0xff, 0xff, 0xff, 0xff, 0x7f, 0x00]],
    ['a varint longer than five bytes', [0x00, 0x80, 0x80, 0x80, 0x80, 0x80, 0x00]],
    ['an entry running past the entries section', [0x00, 0x05, 0x00, 0x01]],
  ])('rejects %s as CORRUPT_BLOCK_PAYLOAD', (_label, entryBytes) => {
    const payload = new Uint8Array(entryBytes.length + 12)
    payload.set(entryBytes)
    const view = new DataView(payload.buffer)
    view.setUint32(entryBytes.length, 0, true)
    view.setUint32(entryBytes.length + 4, 1, true)
    view.setUint32(entryBytes.length + 8, 1, true)

    expect(captureError(() => deserializeSortedBlock(withPayload(payload)))).toStrictEqual(
      parseFailure('CORRUPT_BLOCK_PAYLOAD'),
    )
  })

  it('rejects an artifact without its block section', () => {
    const bytes = editArtifact(serializeSortedBlock(restartPointSortedBlock(fruit)), {
      sections: { [BLOCK_SECTION]: () => new Uint8Array(0) },
    })

    expect(captureError(() => deserializeSortedBlock(bytes))).toStrictEqual(parseFailure('CORRUPT_BLOCK_PAYLOAD'))
  })
})

describe('serializeSortedBlock failures', () => {
  it('rejects an object this package did not produce', () => {
    const impostor = { ...restartPointSortedBlock(fruit) }

    expect(captureError(() => serializeSortedBlock(impostor))).toStrictEqual(invalidInput('FOREIGN_SORTED_BLOCK'))
  })
})

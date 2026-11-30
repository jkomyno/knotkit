import { editArtifact, throughJson } from 'knotkit/testing'
import { float64Codec, uint32Codec } from 'knotkit/wire'
import { describe, expect, it } from 'bun:test'
import { denseIntegerMinPriorityQueue, numberOrder } from '../../src'
import {
  deserializePriorityQueue,
  deserializePriorityQueueJson,
  serializePriorityQueue,
  serializePriorityQueueJson,
} from '../../src/wire'

const codecs = { keyCodec: float64Codec, valueCodec: uint32Codec }

describe('dense integer priority queue wire', () => {
  it('preserves exact heap order and spare capacity across both formats', () => {
    const queue = denseIntegerMinPriorityQueue(8, numberOrder, [
      [2.5, 4],
      [1, 1],
      [1, 7],
      [-0.5, 2],
    ])
    const json = serializePriorityQueueJson(queue)
    const binary = serializePriorityQueue(queue, codecs.keyCodec, codecs.valueCodec, { integrity: true })
    const restored = [
      deserializePriorityQueue(binary, numberOrder, codecs),
      deserializePriorityQueueJson(throughJson(json), numberOrder),
    ]

    for (const decoded of restored) {
      expect(serializePriorityQueueJson(decoded)).toEqual(json)
      decoded.push(-2, 6)
      expect(decoded.popEntry()).toEqual([-2, 6])
      expect(() => decoded.push(-3, 8)).toThrow(expect.objectContaining({ code: 'INVALID_VALUE' }))
    }
  })

  it('rejects reserved headers, unknown kinds and oversized dense domains', () => {
    const bytes = serializePriorityQueue(
      denseIntegerMinPriorityQueue(4, numberOrder),
      codecs.keyCodec,
      codecs.valueCodec,
    )
    const edit = (offset: number, value: number) =>
      editArtifact(bytes, {
        header: (header) => header.setUint32(offset, value, true),
      })

    expect(() => deserializePriorityQueue(edit(0, 255), numberOrder, codecs)).toThrow(
      expect.objectContaining({ code: 'UNKNOWN_KIND' }),
    )
    expect(() => deserializePriorityQueue(edit(28, 1), numberOrder, codecs)).toThrow(
      expect.objectContaining({ code: 'INVALID_PACKAGE_HEADER' }),
    )
    expect(() => deserializePriorityQueue(edit(24, 1_000_001), numberOrder, codecs)).toThrow(
      expect.objectContaining({ code: 'DECODE_BUDGET_EXCEEDED' }),
    )
  })

  it('rejects out-of-domain entries and a violated heap order before restoring', () => {
    const snapshot = serializePriorityQueueJson(denseIntegerMinPriorityQueue(2, numberOrder))

    expect(() => deserializePriorityQueueJson({ ...snapshot, entries: [[1, 2]] }, numberOrder)).toThrow(
      expect.objectContaining({ code: 'INVALID_VALUE' }),
    )
    expect(() =>
      deserializePriorityQueueJson(
        {
          ...snapshot,
          entries: [
            [2, 0],
            [1, 1],
          ],
        },
        numberOrder,
      ),
    ).toThrow(expect.objectContaining({ code: 'HEAP_INVARIANT_VIOLATION' }))
  })
})

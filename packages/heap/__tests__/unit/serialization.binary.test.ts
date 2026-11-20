import { readFile } from 'node:fs/promises'
import { serializeEnvelope, stringCodec, uint32Codec } from 'knotkit/wire'
import {
  __BINARY_HEAP_LAYOUTS,
  __BINARY_PRIORITY_QUEUE_LAYOUTS,
  HEAP_PARSE_ERROR_CODES,
  HeapInvalidInputError,
  __K_HEAP_LAYOUTS,
  __K_PRIORITY_QUEUE_LAYOUTS,
  type Heap,
  type PriorityQueue,
  minBinaryHeap,
  minKHeap,
  minPriorityQueue,
  numberOrder,
  stringOrder,
} from '../../src'
import {
  type DeserializeHeapOptions,
  type DeserializePriorityQueueOptions,
  deserializeHeap,
  deserializeHeapJson,
  deserializePriorityQueue,
  deserializePriorityQueueJson,
  serializeHeap,
  serializeHeapJson,
  serializePriorityQueue,
  serializePriorityQueueJson,
} from '../../src/wire'

const isNumber = (value: unknown): value is number => typeof value === 'number'
const isString = (value: unknown): value is string => typeof value === 'string'

interface HeapCase {
  readonly kind: string
  readonly create: (values: readonly number[]) => Heap<number>
}

interface PriorityQueueCase {
  readonly kind: string
  readonly create: (entries: readonly (readonly [number, string])[]) => PriorityQueue<number, string>
}

const heapCases: readonly HeapCase[] = [
  ...Object.entries(__BINARY_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create(numberOrder, values),
  })),
  ...Object.entries(__K_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create(4, numberOrder, values),
  })),
]

const priorityQueueCases: readonly PriorityQueueCase[] = [
  ...Object.entries(__BINARY_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, string])[]) => create(numberOrder, entries),
  })),
  ...Object.entries(__K_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, string])[]) => create(4, numberOrder, entries),
  })),
]

describe('binary heap serialization', () => {
  it.each(heapCases)('round-trips $kind with exact internal node order', ({ create }) => {
    const source = create([30, 1, 50, 20, 10, 40])
    const bytes = serializeHeap(source, uint32Codec)
    const restored = deserializeHeap(bytes, numberOrder, { codec: uint32Codec, isElement: isNumber })

    expect(restored.kind).toBe(source.kind)
    expect((restored as { readonly arity?: number }).arity).toBe((source as { readonly arity?: number }).arity)
    expect(serializeHeapJson(restored).nodes).toEqual(serializeHeapJson(source).nodes)
  })

  it.each(priorityQueueCases)('round-trips $kind with exact internal entry order', ({ create }) => {
    const source = create([
      [5, 'a'],
      [1, 'b'],
      [3, 'c'],
      [2, 'd'],
    ])
    const bytes = serializePriorityQueue(source, uint32Codec, stringCodec)
    const restored = deserializePriorityQueue(bytes, numberOrder, {
      keyCodec: uint32Codec,
      valueCodec: stringCodec,
      isKey: isNumber,
      isValue: isString,
    })

    expect(restored.kind).toBe(source.kind)
    expect((restored as { readonly arity?: number }).arity).toBe((source as { readonly arity?: number }).arity)
    expect(serializePriorityQueueJson(restored).entries).toEqual(serializePriorityQueueJson(source).entries)
  })

  it.each([2, 4, Number.MAX_SAFE_INTEGER])('round-trips a k-heap with arity %s', (arity) => {
    const source = minKHeap(arity, numberOrder, [2, 1])
    const restored = deserializeHeap(serializeHeap(source, uint32Codec), numberOrder, { codec: uint32Codec })

    expect(restored).toMatchObject({ kind: 'k-min', arity, size: 2 })
  })

  it('rejects an out-of-range binary arity', () => {
    const changed = serializeHeap(minKHeap(4, numberOrder, [1]), uint32Codec)
    new DataView(changed.buffer).setFloat64(24, 1, true)

    expect(() => deserializeHeap(changed, numberOrder, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'INVALID_ARITY' }),
    )
  })

  it('rejects a node run that violates the supplied heap order', () => {
    const changed = serializeHeap(minBinaryHeap(numberOrder, [1, 2]), uint32Codec)
    const nodeOffset = firstSectionOffset(changed)
    new DataView(changed.buffer).setUint32(nodeOffset + 4, 0, true)

    expect(() => deserializeHeap(changed, numberOrder, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'HEAP_INVARIANT_VIOLATION' }),
    )
  })

  it('reconciles the declared node count against a shorter still-valid prefix', () => {
    const changed = serializeHeap(minBinaryHeap(numberOrder, [1, 2]), uint32Codec)
    const directoryOffset = 48
    const nodeOffset = firstSectionOffset(changed)
    new DataView(changed.buffer).setUint32(directoryOffset + 8, 4, true)
    changed.fill(0, nodeOffset + 4)

    expect(() => deserializeHeap(changed, numberOrder, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'INVALID_CODEC_RESULT' }),
    )
  })

  it('rejects transposed priority-queue codecs', () => {
    const source = minPriorityQueue(numberOrder, [
      [2, 'a'],
      [1, 'b'],
    ])
    const bytes = serializePriorityQueue(source, uint32Codec, stringCodec)

    expect(() =>
      deserializePriorityQueue(bytes, stringOrder, {
        keyCodec: stringCodec,
        valueCodec: uint32Codec,
      }),
    ).toThrow(expect.objectContaining({ code: 'INVALID_CODEC_RESULT' }))
  })

  it('rejects duplicate decoded priority-queue values', () => {
    const source = minPriorityQueue(numberOrder, [
      [2, 10],
      [1, 20],
    ])
    const bytes = serializePriorityQueue(source, uint32Codec, uint32Codec)
    const duplicateCodec = {
      encode: uint32Codec.encode,
      decode: (input: Uint8Array) => ({ value: 0, bytesRead: uint32Codec.decode(input).bytesRead }),
    }

    expect(() =>
      deserializePriorityQueue(bytes, numberOrder, {
        keyCodec: uint32Codec,
        valueCodec: duplicateCodec,
      }),
    ).toThrow(expect.objectContaining({ code: 'DUPLICATE_VALUE' }))
  })

  it('round-trips empty and single-element heaps', () => {
    for (const values of [[], [7]]) {
      const source = minBinaryHeap(numberOrder, values)
      const restored = deserializeHeap(serializeHeap(source, uint32Codec), numberOrder, { codec: uint32Codec })

      expect(serializeHeapJson(restored)).toEqual(serializeHeapJson(source))
    }
  })

  it('enforces the decode budget before invoking the supplied order', () => {
    const changed = serializeHeap(minBinaryHeap(numberOrder), uint32Codec)
    new DataView(changed.buffer).setUint32(20, 1_000_001, true)
    const order = vi.fn<typeof numberOrder>(numberOrder)

    expect(() => deserializeHeap(changed, order, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'DECODE_BUDGET_EXCEEDED' }),
    )
    expect(order).not.toHaveBeenCalled()
  })

  it('rejects a heap artifact at the priority-queue entrypoint', () => {
    const bytes = serializeHeap(minBinaryHeap(numberOrder, [1]), uint32Codec)

    expect(() =>
      deserializePriorityQueue(bytes, numberOrder, {
        keyCodec: uint32Codec,
        valueCodec: stringCodec,
      }),
    ).toThrow(expect.objectContaining({ code: 'INVALID_PACKAGE_HEADER' }))
  })

  it('rejects non-injective codecs before emitting an artifact', () => {
    const codec = {
      encode: () => Uint8Array.of(1),
      decode: () => ({ value: 0, bytesRead: 1 }),
    }

    expect(() => serializeHeap(minBinaryHeap(numberOrder, [1, 2]), codec)).toThrow(
      expect.objectContaining<Partial<HeapInvalidInputError>>({ code: 'NON_INJECTIVE_CODEC' }),
    )
  })

  it('maps an arbitrary codec decode failure before restoring', () => {
    const bytes = serializeHeap(minBinaryHeap(numberOrder, [1]), uint32Codec)
    const failure = new Error('codec stopped')

    expect(() =>
      deserializeHeap(bytes, numberOrder, {
        codec: {
          encode: uint32Codec.encode,
          decode: () => {
            throw failure
          },
        },
      }),
    ).toThrow(
      expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('codec stopped') }),
    )
  })

  it('maps a codec encode failure to the package invalid-input contract', () => {
    const codec = {
      encode: () => {
        throw new Error('codec stopped')
      },
      decode: uint32Codec.decode,
    }

    expect(() => serializeHeap(minBinaryHeap(numberOrder, [1]), codec)).toThrow(
      expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('codec stopped') }),
    )
  })

  it('maps a decoded node rejected by isElement to the codec-result failure', () => {
    const bytes = serializeHeap(minBinaryHeap(numberOrder, [1]), uint32Codec)

    expect(() =>
      deserializeHeap(bytes, numberOrder, {
        codec: uint32Codec,
        isElement: (_value): _value is number => false,
      }),
    ).toThrow(expect.objectContaining({ code: 'INVALID_CODEC_RESULT', message: expect.stringContaining('index 0') }))
  })

  it('rejects foreign package magic and unstable buffers', () => {
    const foreign = serializeEnvelope({
      magic: Uint8Array.of(0x4b, 0x4b, 0x44, 0x53),
      payloadVersion: 1,
      packageHeader: new Uint8Array(32),
      sections: [],
    })
    expect(() => deserializeHeap(foreign, numberOrder, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'INVALID_MAGIC' }),
    )

    const bytes = serializeHeap(minBinaryHeap(numberOrder, [1]), uint32Codec)
    const shared = new Uint8Array(new SharedArrayBuffer(bytes.byteLength))
    shared.set(bytes)
    expect(() => deserializeHeap(shared, numberOrder, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'UNSTABLE_BUFFER' }),
    )
  })

  it('uses explicit rename failures in both directions', () => {
    const json = serializeHeapJson(minBinaryHeap(numberOrder, [1]))
    const binary = serializeHeap(minBinaryHeap(numberOrder, [1]), uint32Codec)

    expect(() => deserializeHeap(json, numberOrder, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'WRONG_FORMAT' }),
    )
    expect(() => deserializeHeapJson(binary, numberOrder, { isElement: isNumber })).toThrow(
      expect.objectContaining({ code: 'WRONG_FORMAT' }),
    )
    expect(() => deserializeHeap(JSON.parse(JSON.stringify(binary)), numberOrder, { codec: uint32Codec })).toThrow(
      /Uint8Array/,
    )
    expect(() => deserializePriorityQueueJson(binary, numberOrder, { isKey: isNumber, isValue: isString })).toThrow(
      expect.objectContaining({ code: 'WRONG_FORMAT' }),
    )
  })

  it('verifies optional integrity metadata', () => {
    const bytes = serializeHeap(minBinaryHeap(numberOrder, [1]), uint32Codec, { integrity: true })
    bytes[16] ^= 1

    expect(() => deserializeHeap(bytes, numberOrder, { codec: uint32Codec })).toThrow(
      expect.objectContaining({ code: 'INTEGRITY_MISMATCH' }),
    )
  })

  it('treats an absent element codec as invalid input in both directions', () => {
    const heap = minBinaryHeap(numberOrder, [1])
    const bytes = serializeHeap(heap, uint32Codec)
    const queue = minPriorityQueue(numberOrder, [[1, 'a']])
    const queueBytes = serializePriorityQueue(queue, uint32Codec, stringCodec)
    const missing = { code: 'MISSING_ELEMENT_CODEC' }
    const noCodec = {} as DeserializeHeapOptions<number>
    const noCodecs = {} as DeserializePriorityQueueOptions<number, string>

    expect(() => serializeHeap(heap, undefined as unknown as typeof uint32Codec)).toThrow(
      expect.objectContaining(missing),
    )
    expect(() => serializePriorityQueue(queue, uint32Codec, undefined as unknown as typeof stringCodec)).toThrow(
      expect.objectContaining(missing),
    )
    expect(() => deserializeHeap(bytes, numberOrder, noCodec)).toThrow(expect.objectContaining(missing))
    expect(() => deserializeHeap(bytes, numberOrder, noCodec)).toThrow(HeapInvalidInputError)
    expect(() => deserializePriorityQueue(queueBytes, numberOrder, noCodecs)).toThrow(expect.objectContaining(missing))
    expect(() => deserializePriorityQueue(queueBytes, numberOrder, noCodecs)).toThrow(HeapInvalidInputError)
  })

  it('lists every binary parse code once', () => {
    expect(new Set(HEAP_PARSE_ERROR_CODES).size).toBe(HEAP_PARSE_ERROR_CODES.length)
    expect(HEAP_PARSE_ERROR_CODES).toEqual(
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

  const goldenCases = [
    ...heapCases.map(({ kind, create }) => ({
      kind,
      bytes: () => serializeHeap(create([5, 1, 3]), uint32Codec),
    })),
    ...priorityQueueCases.map(({ kind, create }) => ({
      kind,
      bytes: () =>
        serializePriorityQueue(
          create([
            [5, 'a'],
            [1, 'b'],
            [3, 'c'],
          ]),
          uint32Codec,
          stringCodec,
        ),
    })),
  ]

  it.each(goldenCases)('matches the $kind golden fixture', async ({ kind, bytes }) => {
    const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))

    expect(bytes()).toEqual(fixture)
  })
})

function firstSectionOffset(bytes: Uint8Array): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(52, true)
}

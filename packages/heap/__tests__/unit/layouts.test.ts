import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { serializeEnvelope, stringCodec, uint32Codec } from 'knotkit/wire'
import {
  BINARY_HEAP_KINDS,
  __BINARY_HEAP_LAYOUTS,
  BINARY_PRIORITY_QUEUE_KINDS,
  __BINARY_PRIORITY_QUEUE_LAYOUTS,
  K_HEAP_KINDS,
  __K_HEAP_LAYOUTS,
  K_PRIORITY_QUEUE_KINDS,
  __K_PRIORITY_QUEUE_LAYOUTS,
  HEAP_PARSE_ERROR_CODES,
  HeapParseError,
  type Heap,
  type PriorityQueue,
  numberOrder,
} from '../../src'
import {
  deserializeHeap,
  deserializePriorityQueue,
  serializeHeap,
  serializeHeapJson,
  serializePriorityQueue,
  serializePriorityQueueJson,
} from '../../src/wire'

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

interface HeapCase {
  readonly kind: string
  readonly create: (values: readonly number[]) => Heap<number>
}

const heapCases: readonly HeapCase[] = [
  ...Object.entries(__BINARY_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create<number>(numberOrder, values),
  })),
  ...Object.entries(__K_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create<number>(4, numberOrder, values),
  })),
]

interface PriorityQueueCase {
  readonly kind: string
  readonly create: (entries: readonly (readonly [number, string])[]) => PriorityQueue<number, string>
}

const priorityQueueCases: readonly PriorityQueueCase[] = [
  ...Object.entries(__BINARY_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, string])[]) => create<number, string>(numberOrder, entries),
  })),
  ...Object.entries(__K_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, string])[]) => create<number, string>(4, numberOrder, entries),
  })),
]

describe('__BINARY_HEAP_LAYOUTS', () => {
  it('holds one factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(__BINARY_HEAP_LAYOUTS).toSorted()).toEqual([...BINARY_HEAP_KINDS].toSorted())

    for (const [kind, create] of Object.entries(__BINARY_HEAP_LAYOUTS)) {
      expect(create(numberOrder).kind).toBe(kind)
    }
  })
})

describe('__K_HEAP_LAYOUTS', () => {
  it('holds one arity-first factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(__K_HEAP_LAYOUTS).toSorted()).toEqual([...K_HEAP_KINDS].toSorted())

    for (const [kind, create] of Object.entries(__K_HEAP_LAYOUTS)) {
      expect(create(4, numberOrder).kind).toBe(kind)
    }
  })
})

describe('__BINARY_PRIORITY_QUEUE_LAYOUTS', () => {
  it('holds one factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(__BINARY_PRIORITY_QUEUE_LAYOUTS).toSorted()).toEqual([...BINARY_PRIORITY_QUEUE_KINDS].toSorted())

    for (const [kind, create] of Object.entries(__BINARY_PRIORITY_QUEUE_LAYOUTS)) {
      expect(create<number, string>(numberOrder).kind).toBe(kind)
    }
  })
})

describe('__K_PRIORITY_QUEUE_LAYOUTS', () => {
  it('holds one arity-first factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(__K_PRIORITY_QUEUE_LAYOUTS).toSorted()).toEqual([...K_PRIORITY_QUEUE_KINDS].toSorted())

    for (const [kind, create] of Object.entries(__K_PRIORITY_QUEUE_LAYOUTS)) {
      expect(create<number, string>(4, numberOrder).kind).toBe(kind)
    }
  })
})

describe('the layout tables', () => {
  it('reject mutation, so a caller cannot swap a layout for every other caller', () => {
    for (const table of [
      __BINARY_HEAP_LAYOUTS,
      __K_HEAP_LAYOUTS,
      __BINARY_PRIORITY_QUEUE_LAYOUTS,
      __K_PRIORITY_QUEUE_LAYOUTS,
    ]) {
      expect(Object.isFrozen(table)).toBe(true)
    }
  })
})

describe('binary layout enrollment', () => {
  it.each(heapCases)('round-trips and matches the $kind golden heap artifact', async ({ kind, create }) => {
    const source = create([5, 1, 3])
    const bytes = serializeHeap(source, uint32Codec)
    const restored = deserializeHeap(bytes, numberOrder, { codec: uint32Codec })
    const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))

    expect(restored.kind).toBe(kind)
    expect(serializeHeapJson(restored)).toEqual(serializeHeapJson(source))
    expect(bytes).toEqual(fixture)
  })

  it.each(priorityQueueCases)(
    'round-trips and matches the $kind golden priority-queue artifact',
    async ({ kind, create }) => {
      const source = create([
        [5, 'a'],
        [1, 'b'],
        [3, 'c'],
      ])
      const bytes = serializePriorityQueue(source, uint32Codec, stringCodec)
      const restored = deserializePriorityQueue(bytes, numberOrder, {
        keyCodec: uint32Codec,
        valueCodec: stringCodec,
      })
      const fixture = new Uint8Array(await readFile(new URL(`../fixtures/golden/${kind}.bin`, import.meta.url)))

      expect(restored.kind).toBe(kind)
      expect(serializePriorityQueueJson(restored)).toEqual(serializePriorityQueueJson(source))
      expect(bytes).toEqual(fixture)
    },
  )

  it('keeps every shared binary parse-code spelling', () => {
    expect(HEAP_PARSE_ERROR_CODES).toEqual(expect.arrayContaining([...SHARED_BINARY_PARSE_CODES]))
  })

  it('maps truncated and foreign envelopes to HeapParseError', () => {
    const bytes = serializeHeap(__BINARY_HEAP_LAYOUTS['binary-min'](numberOrder, [1]), uint32Codec)
    const deserializeTruncated = () => deserializeHeap(bytes.slice(0, -1), numberOrder, { codec: uint32Codec })
    expect(deserializeTruncated).toThrow(HeapParseError)
    expect(deserializeTruncated).toThrow(
      expect.objectContaining<Partial<HeapParseError>>({
        moduleName: 'knotkit/heap',
        code: 'TRUNCATED_PAYLOAD',
      }),
    )

    for (const magic of ['KKDS', 'KKSS', 'KKTR']) {
      const foreign = serializeEnvelope({
        magic: new TextEncoder().encode(magic),
        payloadVersion: 1,
        packageHeader: new Uint8Array(),
        sections: [],
      })
      const deserializeForeign = () => deserializeHeap(foreign, numberOrder, { codec: uint32Codec })
      expect(deserializeForeign).toThrow(HeapParseError)
      expect(deserializeForeign).toThrow(expect.objectContaining<Partial<HeapParseError>>({ code: 'INVALID_MAGIC' }))
    }
  })
})

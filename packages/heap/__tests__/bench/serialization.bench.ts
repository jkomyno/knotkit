import { splitmix32 } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { uint32Codec } from 'knotkit/wire'
import { test } from 'bun:test'
import assert from 'node:assert/strict'
import {
  __BINARY_HEAP_LAYOUTS,
  __BINARY_PRIORITY_QUEUE_LAYOUTS,
  __K_HEAP_LAYOUTS,
  __K_PRIORITY_QUEUE_LAYOUTS,
  type Heap,
  type PriorityQueue,
  numberOrder,
} from '../../src'
import {
  deserializeHeap,
  deserializeHeapJson,
  deserializePriorityQueue,
  deserializePriorityQueueJson,
  serializeHeap,
  serializeHeapJson,
  serializePriorityQueue,
  serializePriorityQueueJson,
} from '../../src/wire'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const utf8 = new TextEncoder()
const INPUT_COUNT = 4

const SMALL_OPTIONS = {
  iterations: 200,
  time: 1_500,
  warmupIterations: 20,
  warmupTime: 250,
} as const

const LARGE_OPTIONS = {
  iterations: 50,
  time: 2_500,
  warmupIterations: 10,
  warmupTime: 250,
} as const

const SIZE_OPTIONS = {
  iterations: 100,
  time: 250,
  warmupIterations: 10,
  warmupTime: 50,
} as const

const isNumber = (value: unknown): value is number => typeof value === 'number'

interface HeapLayout {
  readonly kind: string
  readonly create: (values: readonly number[]) => Heap<number>
}

interface PriorityQueueLayout {
  readonly kind: string
  readonly create: (entries: readonly (readonly [number, number])[]) => PriorityQueue<number, number>
}

const heapLayouts: readonly HeapLayout[] = [
  ...Object.entries(__BINARY_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create(numberOrder, values),
  })),
  ...Object.entries(__K_HEAP_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (values: readonly number[]) => create(4, numberOrder, values),
  })),
]

const priorityQueueLayouts: readonly PriorityQueueLayout[] = [
  ...Object.entries(__BINARY_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, number])[]) => create(numberOrder, entries),
  })),
  ...Object.entries(__K_PRIORITY_QUEUE_LAYOUTS).map(([kind, create]) => ({
    kind,
    create: (entries: readonly (readonly [number, number])[]) => create(4, numberOrder, entries),
  })),
]

function randomValues(size: number, seed: number): readonly number[] {
  const random = splitmix32(seed)

  return Array.from({ length: size }, () => Math.floor(random() * 0x1_0000_0000))
}

for (const size of [1_000, 10_000]) {
  const options = size === 1_000 ? SMALL_OPTIONS : LARGE_OPTIONS

  for (const layout of heapLayouts) {
    const inputs = Array.from({ length: INPUT_COUNT }, (_, inputIndex) =>
      layout.create(randomValues(size, 0x4ea9_0000 + size + inputIndex)),
    )
    const jsonInputs = inputs.map((input) => JSON.stringify(serializeHeapJson(input)))
    const binaryInputs = inputs.map((input) => serializeHeap(input, uint32Codec))
    const sizeRatios = binaryInputs.map((bytes, index) => bytes.byteLength / utf8.encode(jsonInputs[index]).byteLength)
    const maximumSizeRatio = Math.max(...sizeRatios)

    assert.ok(maximumSizeRatio <= 0.5)
    let inputIndex = 0

    benchmark(`serialize JSON (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize JSON (kind = ${layout.kind}, N = ${size})`, () => {
        const json = JSON.stringify(serializeHeapJson(inputs[inputIndex]))

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = json.length
      }).run(options)
    })

    benchmark(`deserialize JSON (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize JSON (kind = ${layout.kind}, N = ${size})`, () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializeHeapJson(parsed, numberOrder, { isElement: isNumber })

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size
      }).run(options)
    })

    benchmark(`serialize binary (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize binary (kind = ${layout.kind}, N = ${size})`, () => {
        const bytes = serializeHeap(inputs[inputIndex], uint32Codec)

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = bytes.byteLength
      }).run(options)
    })

    benchmark(`deserialize binary (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize binary (kind = ${layout.kind}, N = ${size})`, () => {
        const restored = deserializeHeap(binaryInputs[inputIndex], numberOrder, { codec: uint32Codec })

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size
      }).run(options)
    })

    benchmark(
      `size binary / JSON (kind = ${layout.kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`,
      async ({ bench }) => {
        await bench(`size binary / JSON (kind = ${layout.kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`, () => {
          sink[0] = maximumSizeRatio
        }).run(SIZE_OPTIONS)
      },
    )
  }

  for (const layout of priorityQueueLayouts) {
    const inputs = Array.from({ length: INPUT_COUNT }, (_, inputIndex) => {
      const values = randomValues(size, 0x9a17_0000 + size + inputIndex)
      const entries = values.map((key, value) => [key, value] as const)

      return layout.create(entries)
    })
    const jsonInputs = inputs.map((input) => JSON.stringify(serializePriorityQueueJson(input)))
    const binaryInputs = inputs.map((input) => serializePriorityQueue(input, uint32Codec, uint32Codec))
    const sizeRatios = binaryInputs.map((bytes, index) => bytes.byteLength / utf8.encode(jsonInputs[index]).byteLength)
    const maximumSizeRatio = Math.max(...sizeRatios)

    assert.ok(maximumSizeRatio <= 0.5)
    let inputIndex = 0

    benchmark(`serialize JSON (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize JSON (kind = ${layout.kind}, N = ${size})`, () => {
        const json = JSON.stringify(serializePriorityQueueJson(inputs[inputIndex]))

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = json.length
      }).run(options)
    })

    benchmark(`deserialize JSON (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize JSON (kind = ${layout.kind}, N = ${size})`, () => {
        const parsed: unknown = JSON.parse(jsonInputs[inputIndex])
        const restored = deserializePriorityQueueJson(parsed, numberOrder, {
          isKey: isNumber,
          isValue: isNumber,
        })

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size
      }).run(options)
    })

    benchmark(`serialize binary (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`serialize binary (kind = ${layout.kind}, N = ${size})`, () => {
        const bytes = serializePriorityQueue(inputs[inputIndex], uint32Codec, uint32Codec)

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = bytes.byteLength
      }).run(options)
    })

    benchmark(`deserialize binary (kind = ${layout.kind}, N = ${size})`, async ({ bench }) => {
      await bench(`deserialize binary (kind = ${layout.kind}, N = ${size})`, () => {
        const restored = deserializePriorityQueue(binaryInputs[inputIndex], numberOrder, {
          keyCodec: uint32Codec,
          valueCodec: uint32Codec,
        })

        inputIndex = (inputIndex + 1) & (INPUT_COUNT - 1)
        sink[0] = restored.size
      }).run(options)
    })

    benchmark(
      `size binary / JSON (kind = ${layout.kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`,
      async ({ bench }) => {
        await bench(`size binary / JSON (kind = ${layout.kind}, N = ${size}, max ratio = ${maximumSizeRatio.toFixed(6)})`, () => {
          sink[0] = maximumSizeRatio
        }).run(SIZE_OPTIONS)
      },
    )
  }
}
